import { describe, it, expect, vi, beforeEach } from 'vitest';
import { ObjectId, Collection } from 'mongodb';
import { BaseRepository } from '@/server/repositories/base.repository';

// Concrete implementation for testing
interface TestDoc {
  _id?: ObjectId;
  name: string;
  value?: number;
}

class TestRepo extends BaseRepository<TestDoc> {
  constructor(private col: Collection<TestDoc>) {
    super();
  }
  protected async getCollection(): Promise<Collection<TestDoc>> {
    return this.col;
  }
}

function makeCollection() {
  const toArray = vi.fn().mockResolvedValue([]);
  const cursor = { toArray };

  return {
    findOne: vi.fn().mockResolvedValue(null),
    find: vi.fn().mockReturnValue(cursor),
    insertOne: vi.fn().mockResolvedValue({ insertedId: new ObjectId() }),
    findOneAndUpdate: vi.fn().mockResolvedValue(null),
    deleteOne: vi.fn().mockResolvedValue({ deletedCount: 0 }),
    countDocuments: vi.fn().mockResolvedValue(0),
    aggregate: vi.fn().mockReturnValue({ toArray: vi.fn().mockResolvedValue([]) }),
    distinct: vi.fn().mockResolvedValue([]),
    _cursor: cursor, // expose for per-test overrides
  };
}

describe('BaseRepository', () => {
  let col: ReturnType<typeof makeCollection>;
  let repo: TestRepo;

  beforeEach(() => {
    col = makeCollection();
    repo = new TestRepo(col as unknown as Collection<TestDoc>);
  });

  // ── findById ───────────────────────────────────────────────────────────────

  describe('findById', () => {
    it('returns the document when found (string id)', async () => {
      const id = new ObjectId();
      const doc = { _id: id, name: 'test' };
      col.findOne.mockResolvedValue(doc);

      const result = await repo.findById(id.toString());

      expect(result).toEqual(doc);
      expect(col.findOne).toHaveBeenCalledWith({ _id: id });
    });

    it('returns the document when found (ObjectId)', async () => {
      const id = new ObjectId();
      const doc = { _id: id, name: 'test' };
      col.findOne.mockResolvedValue(doc);

      expect(await repo.findById(id)).toEqual(doc);
    });

    it('returns null when not found', async () => {
      col.findOne.mockResolvedValue(null);
      expect(await repo.findById(new ObjectId().toString())).toBeNull();
    });
  });

  // ── find ───────────────────────────────────────────────────────────────────

  describe('find', () => {
    it('returns all matching documents', async () => {
      const docs = [{ _id: new ObjectId(), name: 'a' }];
      col._cursor.toArray.mockResolvedValue(docs);

      const result = await repo.find({ name: 'a' } as any);

      expect(result).toEqual(docs);
      expect(col.find).toHaveBeenCalledWith({ name: 'a' }, expect.any(Object));
    });

    it('applies sort when provided', async () => {
      col._cursor.toArray.mockResolvedValue([]);
      await repo.find({}, { sort: { name: 1 } });
      expect(col.find).toHaveBeenCalledWith({}, expect.objectContaining({ sort: { name: 1 } }));
    });

    it('applies limit when provided', async () => {
      col._cursor.toArray.mockResolvedValue([]);
      await repo.find({}, { limit: 5 });
      expect(col.find).toHaveBeenCalledWith({}, expect.objectContaining({ limit: 5 }));
    });

    it('applies projection when provided', async () => {
      col._cursor.toArray.mockResolvedValue([]);
      await repo.find({}, { projection: { name: 1 } });
      expect(col.find).toHaveBeenCalledWith({}, expect.objectContaining({ projection: { name: 1 } }));
    });

    it('returns empty array when no matches', async () => {
      col._cursor.toArray.mockResolvedValue([]);
      expect(await repo.find({})).toEqual([]);
    });
  });

  // ── search (paginated) ─────────────────────────────────────────────────────

  describe('search', () => {
    it('returns paginated result with correct metadata', async () => {
      const docs = [{ _id: new ObjectId(), name: 'a' }];
      col._cursor.toArray.mockResolvedValue(docs);
      col.countDocuments.mockResolvedValue(25);

      const result = await repo.search({}, { page: 2, limit: 10 });

      expect(result.data).toEqual(docs);
      expect(result.total).toBe(25);
      expect(result.page).toBe(2);
      expect(result.totalPages).toBe(3);
      expect(result.hasNextPage).toBe(true);
      expect(result.hasPrevPage).toBe(true);
    });

    it('hasPrevPage is false on the first page', async () => {
      col._cursor.toArray.mockResolvedValue([]);
      col.countDocuments.mockResolvedValue(0);

      const result = await repo.search({}, { page: 1, limit: 10 });

      expect(result.hasPrevPage).toBe(false);
    });

    it('hasNextPage is false on the last page', async () => {
      col._cursor.toArray.mockResolvedValue([]);
      col.countDocuments.mockResolvedValue(10);

      const result = await repo.search({}, { page: 1, limit: 10 });

      expect(result.hasNextPage).toBe(false);
    });

    it('defaults to page 1 and limit 10', async () => {
      col._cursor.toArray.mockResolvedValue([]);
      col.countDocuments.mockResolvedValue(0);

      const result = await repo.search({});

      expect(result.page).toBe(1);
      expect(col.find).toHaveBeenCalledWith({}, expect.objectContaining({ skip: 0, limit: 10 }));
    });

    it('adds textScore projection when includeScore is true and $text filter used', async () => {
      col._cursor.toArray.mockResolvedValue([]);
      col.countDocuments.mockResolvedValue(0);

      await repo.search({ $text: { $search: 'hello' } } as any, { includeScore: true });

      expect(col.find).toHaveBeenCalledWith(
        expect.anything(),
        expect.objectContaining({
          projection: expect.objectContaining({ score: { $meta: 'textScore' } }),
        })
      );
    });

    it('skips the correct number of documents for page > 1', async () => {
      col._cursor.toArray.mockResolvedValue([]);
      col.countDocuments.mockResolvedValue(30);

      await repo.search({}, { page: 3, limit: 5 });

      expect(col.find).toHaveBeenCalledWith({}, expect.objectContaining({ skip: 10 }));
    });
  });

  // ── create ─────────────────────────────────────────────────────────────────

  describe('create', () => {
    it('inserts the document and returns it with _id', async () => {
      const insertedId = new ObjectId();
      col.insertOne.mockResolvedValue({ insertedId });

      const result = await repo.create({ name: 'newDoc' } as any);

      expect(result._id).toEqual(insertedId);
      expect(result.name).toBe('newDoc');
    });

    it('adds createdAt and updatedAt timestamps', async () => {
      col.insertOne.mockResolvedValue({ insertedId: new ObjectId() });

      const result = await repo.create({ name: 'x' } as any);

      expect(result.createdAt).toBeInstanceOf(Date);
      expect(result.updatedAt).toBeInstanceOf(Date);
    });
  });

  // ── update ─────────────────────────────────────────────────────────────────

  describe('update', () => {
    it('returns updated document', async () => {
      const id = new ObjectId();
      const updated = { _id: id, name: 'updated' };
      col.findOneAndUpdate.mockResolvedValue(updated);

      const result = await repo.update(id.toString(), { name: 'updated' });

      expect(result).toEqual(updated);
    });

    it('wraps plain data in $set when no operator keys present', async () => {
      const id = new ObjectId();
      col.findOneAndUpdate.mockResolvedValue(null);

      await repo.update(id.toString(), { name: 'x' });

      expect(col.findOneAndUpdate).toHaveBeenCalledWith(
        { _id: id },
        expect.objectContaining({ $set: expect.objectContaining({ name: 'x' }) }),
        { returnDocument: 'after' }
      );
    });

    it('passes operator updates directly without wrapping', async () => {
      const id = new ObjectId();
      col.findOneAndUpdate.mockResolvedValue(null);

      await repo.update(id.toString(), { $set: { name: 'x' } } as any);

      expect(col.findOneAndUpdate).toHaveBeenCalledWith(
        { _id: id },
        { $set: { name: 'x' } },
        { returnDocument: 'after' }
      );
    });

    it('returns null when document not found', async () => {
      col.findOneAndUpdate.mockResolvedValue(null);
      expect(await repo.update(new ObjectId().toString(), { name: 'x' })).toBeNull();
    });

    it('accepts ObjectId directly', async () => {
      const id = new ObjectId();
      col.findOneAndUpdate.mockResolvedValue(null);

      await repo.update(id, { name: 'x' });

      expect(col.findOneAndUpdate).toHaveBeenCalledWith({ _id: id }, expect.anything(), expect.anything());
    });
  });

  // ── delete ─────────────────────────────────────────────────────────────────

  describe('delete', () => {
    it('returns true when document is deleted', async () => {
      col.deleteOne.mockResolvedValue({ deletedCount: 1 });
      expect(await repo.delete(new ObjectId().toString())).toBe(true);
    });

    it('returns false when nothing was deleted', async () => {
      col.deleteOne.mockResolvedValue({ deletedCount: 0 });
      expect(await repo.delete(new ObjectId().toString())).toBe(false);
    });
  });

  // ── count ──────────────────────────────────────────────────────────────────

  describe('count', () => {
    it('returns the count for the given filter', async () => {
      col.countDocuments.mockResolvedValue(42);
      expect(await repo.count({ name: 'x' } as any)).toBe(42);
    });

    it('counts all documents when no filter given', async () => {
      col.countDocuments.mockResolvedValue(10);
      expect(await repo.count()).toBe(10);
      expect(col.countDocuments).toHaveBeenCalledWith({});
    });
  });

  // ── exists ─────────────────────────────────────────────────────────────────

  describe('exists', () => {
    it('returns true when document exists', async () => {
      col.findOne.mockResolvedValue({ _id: new ObjectId() });
      expect(await repo.exists({ name: 'x' } as any)).toBe(true);
    });

    it('returns false when document does not exist', async () => {
      col.findOne.mockResolvedValue(null);
      expect(await repo.exists({ name: 'ghost' } as any)).toBe(false);
    });
  });

  // ── aggregate ─────────────────────────────────────────────────────────────

  describe('aggregate', () => {
    it('returns the aggregation results', async () => {
      const results = [{ count: 5 }];
      col.aggregate.mockReturnValue({ toArray: vi.fn().mockResolvedValue(results) });

      expect(await repo.aggregate([{ $count: 'count' }])).toEqual(results);
    });
  });

  // ── distinct ──────────────────────────────────────────────────────────────

  describe('distinct', () => {
    it('returns distinct values for the field', async () => {
      col.distinct.mockResolvedValue(['a', 'b', 'c']);
      const result = await repo.distinct('name');
      expect(result).toEqual(['a', 'b', 'c']);
    });

    it('passes a filter when provided', async () => {
      col.distinct.mockResolvedValue([]);
      await repo.distinct('name', { value: 1 } as any);
      expect(col.distinct).toHaveBeenCalledWith('name', { value: 1 });
    });
  });
});
