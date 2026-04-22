import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

// ── hoisted mocks ──────────────────────────────────────────────────────────────
// vi.hoisted ensures these exist before the vi.mock factory runs.
// We use a regular function (not arrow) so vi.fn() can be called with `new`.

const mockDb = vi.hoisted(() => ({ collection: vi.fn().mockReturnValue({}) }));

const mockClientInstance = vi.hoisted(() => {
  const inst: any = {};
  inst.db      = vi.fn().mockReturnValue(mockDb);
  inst.close   = vi.fn().mockResolvedValue(undefined);
  inst.connect = vi.fn().mockResolvedValue(inst);
  return inst;
});

const MockMongoClient = vi.hoisted(() =>
  vi.fn(function () { return mockClientInstance; })
);

vi.mock('mongodb', () => ({
  MongoClient: MockMongoClient,
}));

// ── tests ──────────────────────────────────────────────────────────────────────

describe('mongodb', () => {
  let savedEnv: NodeJS.ProcessEnv;

  beforeEach(() => {
    savedEnv = { ...process.env };
    vi.clearAllMocks();
    // Re-configure after clearAllMocks since call history is wiped
    mockClientInstance.connect.mockResolvedValue(mockClientInstance);
    mockClientInstance.db.mockReturnValue(mockDb);
    delete (global as any)._mongoClientPromise;
  });

  afterEach(() => {
    process.env = savedEnv;
    delete (global as any)._mongoClientPromise;
    vi.resetModules();
  });

  describe('getDb', () => {
    it('returns a db using MONGODB_DATABASE env var', async () => {
      process.env.NODE_ENV = 'production';
      process.env.MONGODB_DATABASE = 'test-recipes';

      const { getDb } = await import('@/lib/mongodb');
      const db = await getDb();

      expect(db).toBeDefined();
      expect(mockClientInstance.db).toHaveBeenCalledWith('test-recipes');
    });

    it('falls back to default database name when MONGODB_DATABASE is unset', async () => {
      process.env.NODE_ENV = 'production';
      delete process.env.MONGODB_DATABASE;

      const { getDb } = await import('@/lib/mongodb');
      await getDb();

      expect(mockClientInstance.db).toHaveBeenCalledWith('recetas-de-toti');
    });

    it('returns db object that has a collection method', async () => {
      process.env.NODE_ENV = 'production';

      const { getDb } = await import('@/lib/mongodb');
      const db = await getDb();

      expect(typeof db.collection).toBe('function');
    });
  });

  describe('development mode caching', () => {
    it('sets _mongoClientPromise on global in development', async () => {
      process.env.NODE_ENV = 'development';

      await import('@/lib/mongodb');

      expect((global as any)._mongoClientPromise).toBeDefined();
    });

    it('reuses existing global promise in development', async () => {
      process.env.NODE_ENV = 'development';

      const fakePromise = Promise.resolve(mockClientInstance);
      (global as any)._mongoClientPromise = fakePromise;

      const mod = await import('@/lib/mongodb');

      expect(mod.default).toBe(fakePromise);
      // MongoClient should NOT have been called again
      expect(MockMongoClient).not.toHaveBeenCalled();
    });
  });

  describe('production mode', () => {
    it('creates a new MongoClient in production', async () => {
      process.env.NODE_ENV = 'production';

      await import('@/lib/mongodb');

      expect(MockMongoClient).toHaveBeenCalled();
    });

    it('does not set global cache in production', async () => {
      process.env.NODE_ENV = 'production';

      await import('@/lib/mongodb');

      expect((global as any)._mongoClientPromise).toBeUndefined();
    });

    it('uses MONGODB_URI env var', async () => {
      process.env.NODE_ENV = 'production';
      process.env.MONGODB_URI = 'mongodb://custom:27017/mydb';

      await import('@/lib/mongodb');

      expect(MockMongoClient).toHaveBeenCalledWith(
        'mongodb://custom:27017/mydb',
        expect.anything()
      );
    });

    it('falls back to default URI when MONGODB_URI is unset', async () => {
      process.env.NODE_ENV = 'production';
      delete process.env.MONGODB_URI;

      await import('@/lib/mongodb');

      expect(MockMongoClient).toHaveBeenCalledWith(
        'mongodb://localhost:27017/recetas-de-toti',
        expect.anything()
      );
    });
  });

  describe('connection error handling', () => {
    it('propagates connect() rejection', async () => {
      process.env.NODE_ENV = 'production';
      mockClientInstance.connect.mockRejectedValueOnce(new Error('Connection refused'));

      const mod = await import('@/lib/mongodb');

      await expect(mod.default).rejects.toThrow('Connection refused');
    });

    it('getDb propagates connect() rejection', async () => {
      process.env.NODE_ENV = 'production';
      mockClientInstance.connect.mockRejectedValueOnce(new Error('Timeout'));

      const { getDb } = await import('@/lib/mongodb');

      await expect(getDb()).rejects.toThrow('Timeout');
    });
  });

  describe('concurrent getDb calls', () => {
    it('all resolve when connection succeeds', async () => {
      process.env.NODE_ENV = 'production';

      const { getDb } = await import('@/lib/mongodb');
      const [db1, db2, db3] = await Promise.all([getDb(), getDb(), getDb()]);

      expect(db1).toBeDefined();
      expect(db2).toBeDefined();
      expect(db3).toBeDefined();
    });
  });
});
