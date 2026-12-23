// src/config/rateLimits.js

/**
 * Default rate limits per engine.
 * Nilai konservatif untuk menghindari blokir di Termux/mobile IP.
 * Override via constructor parameter jika perlu lebih agresif.
 */
export const DEFAULT_RATE_LIMITS = {
  google: { rpm: 8 },       // Paling agresif blokir
  duckduckgo: { rpm: 15 },  // Lebih toleran
  bing: { rpm: 10 },        // Moderate
  generic: { rpm: 10 }      // Fallback
};