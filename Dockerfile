# Multi-stage build for QR Code Monster
# Build frontend
FROM node:20-alpine AS frontend-builder

WORKDIR /app/client

# Copy frontend package files
COPY client/package*.json ./

# Install frontend dependencies (including devDependencies needed for build)
# Using npm install instead of npm ci due to lockfileVersion compatibility
RUN npm install

# Copy frontend source
COPY client/ ./

# Build frontend
RUN npm run build

# Build backend and serve
FROM node:20-alpine

WORKDIR /app

# Install production dependencies for server
COPY server/package*.json ./
# Using npm install instead of npm ci due to lockfileVersion compatibility
RUN npm install --only=production

# Copy server source code
COPY server/ ./

# Copy built frontend from previous stage
# Note: vite.config.js specifies outDir: 'build'
COPY --from=frontend-builder /app/client/build ./public

# Create database directory
RUN mkdir -p /app/database

# Expose port (Cloud Run will provide PORT env variable)
EXPOSE 8080

# Set environment to production
ENV NODE_ENV=production
ENV PORT=8080

# Initialize database and start server
CMD ["sh", "-c", "node database/setup.js && node src/index.js"]
