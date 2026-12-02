const { getDefaultConfig } = require("expo/metro-config");
const path = require("path");

const config = getDefaultConfig(__dirname);

// Exclude the Cloud Functions directory — it uses Node.js built-ins
// (http2, etc.) that are not available in the React Native runtime.
const functionsDir = path.resolve(__dirname, "functions");
config.resolver.blockList = [
  new RegExp(`^${functionsDir.replace(/\\/g, "\\\\")}.*`),
];

module.exports = config;
