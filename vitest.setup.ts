import '@testing-library/jest-dom';
import { beforeAll, afterAll, afterEach } from 'vitest';

// Mock environment variables for tests
beforeAll(() => {
  process.env.MONGODB_URI = process.env.MONGODB_URI || 'mongodb://localhost:27017/test-db';
  process.env.MONGODB_DATABASE = process.env.MONGODB_DATABASE || 'test-db';
  process.env.JWT_SECRET = process.env.JWT_SECRET || 'test-secret-key';
  process.env.ANTHROPIC_API_KEY = process.env.ANTHROPIC_API_KEY || 'test-api-key';
  process.env.VOYAGE_API_KEY = process.env.VOYAGE_API_KEY || 'test-voyage-key';
});

// Clean up after all tests
afterAll(() => {
  // Cleanup logic if needed
});

afterEach(() => {
  // Reset any mocks after each test
});