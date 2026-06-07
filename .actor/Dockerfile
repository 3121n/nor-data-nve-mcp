# Apify base image with Node.js 20. See https://docs.apify.com/sdk/js/docs/guides/docker-images
FROM apify/actor-node:20 AS builder

# Copy package manifests first to leverage Docker layer caching.
COPY --chown=myuser:myuser package*.json ./

# Install all dependencies (including dev) needed to build the TypeScript sources.
RUN npm install --include=dev --audit=false

# Copy the rest of the source and build dist/.
COPY --chown=myuser:myuser . ./
RUN npm run build

# ---- Final runtime image ----
FROM apify/actor-node:20

# Install production dependencies only, keeping the image small.
COPY --chown=myuser:myuser package*.json ./
RUN npm --quiet set progress=false \
    && npm install --omit=dev --omit=optional \
    && echo "Installed NPM packages:" \
    && (npm list --omit=dev --all || true) \
    && echo "Node.js version:" && node --version \
    && echo "NPM version:" && npm --version \
    && rm -r ~/.npm

# Copy the compiled output from the builder stage.
COPY --from=builder --chown=myuser:myuser /usr/src/app/dist ./dist

# Copy remaining source files (README, .actor, etc.).
COPY --chown=myuser:myuser . ./

# Serve the MCP server over Streamable HTTP in Standby mode.
CMD ["node", "dist/apify.js"]
