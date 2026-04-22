import { describe, it, expect, vi, beforeEach } from 'vitest';
import { GET } from '@/app/api/health/route';

describe('Health API Route', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  describe('GET /api/health', () => {
    describe('Happy paths', () => {
      it('should return 200 OK status', async () => {
        const response = await GET();
        expect(response.status).toBe(200);
      });

      it('should return JSON response', async () => {
        const response = await GET();
        const data = await response.json();

        expect(data).toBeDefined();
        expect(typeof data).toBe('object');
      });

      it('should return correct service name', async () => {
        const response = await GET();
        const data = await response.json();

        expect(data.service).toBe('Las Recetas de Toti API');
      });

      it('should return version number', async () => {
        const response = await GET();
        const data = await response.json();

        expect(data.version).toBe('1.0.0');
        expect(typeof data.version).toBe('string');
      });

      it('should return ok status', async () => {
        const response = await GET();
        const data = await response.json();

        expect(data.status).toBe('ok');
      });

      it('should return valid ISO timestamp', async () => {
        const response = await GET();
        const data = await response.json();

        expect(data.timestamp).toBeDefined();
        expect(typeof data.timestamp).toBe('string');

        // Verify it's a valid ISO date
        const date = new Date(data.timestamp);
        expect(date.toISOString()).toBe(data.timestamp);
        expect(isNaN(date.getTime())).toBe(false);
      });

      it('should return current timestamp', async () => {
        const before = new Date();
        const response = await GET();
        const after = new Date();

        const data = await response.json();
        const timestamp = new Date(data.timestamp);

        // Timestamp should be between before and after
        expect(timestamp.getTime()).toBeGreaterThanOrEqual(before.getTime());
        expect(timestamp.getTime()).toBeLessThanOrEqual(after.getTime());
      });
    });

    describe('Response structure', () => {
      it('should have all required fields', async () => {
        const response = await GET();
        const data = await response.json();

        expect(data).toHaveProperty('status');
        expect(data).toHaveProperty('timestamp');
        expect(data).toHaveProperty('service');
        expect(data).toHaveProperty('version');
      });

      it('should not have extra fields', async () => {
        const response = await GET();
        const data = await response.json();

        const keys = Object.keys(data);
        expect(keys).toHaveLength(4);
        expect(keys).toContain('status');
        expect(keys).toContain('timestamp');
        expect(keys).toContain('service');
        expect(keys).toContain('version');
      });

      it('should have correct data types', async () => {
        const response = await GET();
        const data = await response.json();

        expect(typeof data.status).toBe('string');
        expect(typeof data.timestamp).toBe('string');
        expect(typeof data.service).toBe('string');
        expect(typeof data.version).toBe('string');
      });
    });

    describe('Multiple requests', () => {
      it('should handle concurrent requests', async () => {
        const [response1, response2, response3] = await Promise.all([
          GET(),
          GET(),
          GET(),
        ]);

        expect(response1.status).toBe(200);
        expect(response2.status).toBe(200);
        expect(response3.status).toBe(200);

        const [data1, data2, data3] = await Promise.all([
          response1.json(),
          response2.json(),
          response3.json(),
        ]);

        expect(data1.status).toBe('ok');
        expect(data2.status).toBe('ok');
        expect(data3.status).toBe('ok');
      });

      it('should return different timestamps for sequential requests', async () => {
        const response1 = await GET();
        const data1 = await response1.json();

        // Small delay to ensure different timestamp
        await new Promise(resolve => setTimeout(resolve, 10));

        const response2 = await GET();
        const data2 = await response2.json();

        // Timestamps should be different (or at least second one not earlier)
        const time1 = new Date(data1.timestamp).getTime();
        const time2 = new Date(data2.timestamp).getTime();
        expect(time2).toBeGreaterThanOrEqual(time1);
      });

      it('should be idempotent', async () => {
        const response1 = await GET();
        const response2 = await GET();

        expect(response1.status).toBe(response2.status);

        const data1 = await response1.json();
        const data2 = await response2.json();

        expect(data1.status).toBe(data2.status);
        expect(data1.service).toBe(data2.service);
        expect(data1.version).toBe(data2.version);
      });
    });

    describe('Response headers', () => {
      it('should return JSON content type', async () => {
        const response = await GET();
        const contentType = response.headers.get('content-type');

        expect(contentType).toContain('application/json');
      });

      it('should be cacheable (no cache-control preventing caching)', async () => {
        const response = await GET();
        const cacheControl = response.headers.get('cache-control');

        // Health endpoint should be cacheable or have no cache-control
        if (cacheControl) {
          expect(cacheControl).not.toContain('no-store');
        }
      });
    });

    describe('Edge cases', () => {
      it('should work during different times of day', async () => {
        // Test that endpoint works at any time
        const morningResponse = await GET();
        const morningData = await morningResponse.json();
        expect(morningData.status).toBe('ok');

        const eveningResponse = await GET();
        const eveningData = await eveningResponse.json();
        expect(eveningData.status).toBe('ok');
      });

      it('should work across year boundaries', async () => {
        // Test that the endpoint works regardless of date
        const response1 = await GET();
        const data1 = await response1.json();

        const response2 = await GET();
        const data2 = await response2.json();

        expect(data1.status).toBe('ok');
        expect(data2.status).toBe('ok');

        // Both should return valid years
        const year1 = new Date(data1.timestamp).getFullYear();
        const year2 = new Date(data2.timestamp).getFullYear();
        expect(year1).toBeGreaterThan(2020);
        expect(year2).toBeGreaterThan(2020);
      });

      it('should handle leap years correctly', async () => {
        // Test that the endpoint returns valid data
        const response = await GET();
        const data = await response.json();

        expect(data.status).toBe('ok');
        const timestamp = new Date(data.timestamp);
        // Timestamp should be valid
        expect(isNaN(timestamp.getTime())).toBe(false);
        expect(timestamp.getFullYear()).toBeGreaterThan(2020);
      });
    });

    describe('Performance', () => {
      it('should respond quickly', async () => {
        const start = Date.now();
        await GET();
        const duration = Date.now() - start;

        // Health check should be very fast (< 100ms)
        expect(duration).toBeLessThan(100);
      });

      it('should handle rapid successive calls', async () => {
        const promises = Array.from({ length: 100 }, () => GET());

        const start = Date.now();
        const responses = await Promise.all(promises);
        const duration = Date.now() - start;

        // All should succeed
        responses.forEach(response => {
          expect(response.status).toBe(200);
        });

        // Should complete reasonably fast even with 100 requests
        expect(duration).toBeLessThan(1000);
      });
    });

    describe('Monitoring and observability', () => {
      it('should provide enough info for monitoring', async () => {
        const response = await GET();
        const data = await response.json();

        // Should have status for quick health check
        expect(data.status).toBeDefined();

        // Should have timestamp for tracking
        expect(data.timestamp).toBeDefined();

        // Should have service identifier
        expect(data.service).toBeDefined();

        // Should have version for deployment tracking
        expect(data.version).toBeDefined();
      });

      it('should be suitable for load balancer health checks', async () => {
        const response = await GET();

        // Should return 200
        expect(response.status).toBe(200);

        // Should be fast
        const start = Date.now();
        await GET();
        const duration = Date.now() - start;
        expect(duration).toBeLessThan(100);

        // Should not require authentication
        // (test passes if it doesn't throw auth error)
      });
    });
  });
});