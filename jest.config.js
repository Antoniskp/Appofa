const nextJest = require('next/jest');

const createJestConfig = nextJest({
  dir: './',
});

const customJestConfig = {
  testEnvironment: 'node',
  testMatch: ['**/__tests__/**/*.test.js'],
  // Local review builds can contain source copies with their own tests and mocks.
  modulePathIgnorePatterns: ['<rootDir>/\\.next(?:-[A-Za-z0-9_-]+)?/'],
  setupFiles: ['<rootDir>/jest.setup.js'],
  moduleNameMapper: {
    '^@/(.*)$': '<rootDir>/$1',
    '^next/image$': '<rootDir>/__mocks__/next-image.js',
    '^uuid$': '<rootDir>/__mocks__/uuid.js',
  },
  // Use v8 coverage provider for better performance and compatibility
  coverageProvider: 'v8',
  collectCoverageFrom: [
    'src/**/*.js',
    '!src/index.js',
  ],
  coverageDirectory: 'coverage',
  verbose: true,
  testTimeout: 10000,
};

module.exports = createJestConfig(customJestConfig);
