# Use the official Node.js image as the base image for building
FROM node:22-alpine AS builder

# Set the working directory inside the container
WORKDIR /app

# Copy package.json and package-lock.json (if available)
COPY package*.json ./

# Install all dependencies including dev dependencies for building
RUN npm ci

# Copy the rest of the application code
COPY . .

# Create public directory if it doesn't exist
RUN mkdir -p public

# Build the Next.js application without requiring a live database connection
RUN SKIP_DB_CONNECTION=true npm run build

# Use a smaller image for the final stage
FROM node:22-alpine AS runner

# Set the working directory
WORKDIR /app

# Install su-exec for dropping privileges after fixing mounted /app/data ownership
RUN apk add --no-cache su-exec

# Create a non-root user
RUN addgroup -g 1001 -S nodejs
RUN adduser -S nextjs -u 1001

# Copy standalone build output
COPY --from=builder --chown=nextjs:nodejs /app/.next/standalone ./
COPY --from=builder --chown=nextjs:nodejs /app/.next/static ./.next/static

# Copy public directory if it exists
COPY --from=builder --chown=nextjs:nodejs /app/public ./public

# Create writable local persistence directory for zero-env bootstrap (/app/data)
RUN mkdir -p /app/data && chown -R nextjs:nodejs /app/data

# Copy entrypoint script to auto-fix mounted /app/data ownership before dropping to nextjs
COPY docker-entrypoint.sh /usr/local/bin/docker-entrypoint.sh
RUN chmod +x /usr/local/bin/docker-entrypoint.sh

# Expose port 3333
EXPOSE 3333

# Lightweight container healthcheck using built-in Node (no curl/wget needed)
HEALTHCHECK --interval=30s --timeout=5s --start-period=20s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:' + (process.env.PORT || 3333) + (process.env.BASE_PATH || process.env.NEXT_PUBLIC_BASE_PATH || '').replace(/\/+$/, '') + '/api/health').then((r) => process.exit(r.ok ? 0 : 1)).catch(() => process.exit(1))"

# Set environment variables (using proper key=value format)
ENV NEXT_TELEMETRY_DISABLED=1
ENV NODE_ENV=production
ENV PORT=3333
ENV MATEDRIVE_DATA_DIR=/app/data

VOLUME ["/app/data"]

ENTRYPOINT ["/usr/local/bin/docker-entrypoint.sh"]

# Start the application on port 3333
CMD ["node", "server.js"]