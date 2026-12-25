// craco.config.js
const fs = require("fs");
const path = require("path");
require("dotenv").config();

// Édition absente = école (voir src/lib/edition.js). Il faut l'écrire ici : sans valeur, le compilateur ne peut pas
// retirer le code réservé à l'édition publique (PostHog, Sentry) et le laisse, inactif, dans le site école.
process.env.REACT_APP_EDITION = process.env.REACT_APP_EDITION || 'school';

// Worker pdf.js servi comme fichier statique du site (public/pdf.worker.mjs), précédé du
// complément `.at()` de la page. Il n'est pas découpé par webpack : un worker découpé charge
// ses morceaux par importScripts() avec un chemin absolu, qui échoue dès que le worker n'a
// pas d'URL (« The URL '/static/js/508…' is invalid »). Fichier généré, pas versionné.
const writePdfWorker = () => {
  const polyfill = fs.readFileSync(path.resolve(__dirname, "src/lib/pdfPolyfills.js"), "utf8");
  const pdfJs = fs
    .readFileSync(path.resolve(__dirname, "node_modules/pdfjs-dist/legacy/build/pdf.worker.mjs"), "utf8")
    .replace(/^\/\/# sourceMappingURL=.*$/m, "");
  fs.writeFileSync(path.resolve(__dirname, "public/pdf.worker.mjs"), `{\n${polyfill}\n}\n${pdfJs}`);
};
writePdfWorker();

// Check if we're in development/preview mode (not production build)
// Craco sets NODE_ENV=development for start, NODE_ENV=production for build
const isDevServer = process.env.NODE_ENV !== "production";

// Environment variable overrides
const config = {
  enableHealthCheck: process.env.ENABLE_HEALTH_CHECK === "true",
};

// Conditionally load health check modules only if enabled
let WebpackHealthPlugin;
let setupHealthEndpoints;
let healthPluginInstance;

if (config.enableHealthCheck) {
  WebpackHealthPlugin = require("./plugins/health-check/webpack-health-plugin");
  setupHealthEndpoints = require("./plugins/health-check/health-endpoints");
  healthPluginInstance = new WebpackHealthPlugin();
}

let webpackConfig = {
  // Le même alias « @ » pour les tests.
  jest: {
    configure: { moduleNameMapper: { '^@/(.*)$': '<rootDir>/src/$1' } },
  },
  eslint: {
    configure: {
      extends: ["plugin:react-hooks/recommended"],
      rules: {
        "react-hooks/rules-of-hooks": "error",
        "react-hooks/exhaustive-deps": "warn",
      },
    },
  },
  webpack: {
    alias: {
      '@': path.resolve(__dirname, 'src'),
    },
    configure: (webpackConfig) => {

      // Add ignored patterns to reduce watched directories
        webpackConfig.watchOptions = {
          ...webpackConfig.watchOptions,
          ignored: [
            '**/node_modules/**',
            '**/.git/**',
            '**/build/**',
            '**/dist/**',
            '**/coverage/**',
            '**/public/**',
        ],
      };

      // Add health check plugin to webpack if enabled
      if (config.enableHealthCheck && healthPluginInstance) {
        webpackConfig.plugins.push(healthPluginInstance);
      }

      // fork-ts-checker breaks with ajv v8 overrides; project is JS-only
      webpackConfig.plugins = webpackConfig.plugins.filter(
        (plugin) => plugin?.constructor?.name !== 'ForkTsCheckerWebpackPlugin'
      );

      // Le plugin AdMob publie des source maps qui pointent vers des fichiers absents : sans effet, mais bruyant.
      webpackConfig.ignoreWarnings = [
        ...(webpackConfig.ignoreWarnings || []),
        { module: /node_modules[\\/]@capacitor-community[\\/]admob/, message: /Failed to parse source map/ },
      ];

      return webpackConfig;
    },
  },
};

webpackConfig.devServer = (devServerConfig) => {
  // Add health check endpoints if enabled
  if (config.enableHealthCheck && setupHealthEndpoints && healthPluginInstance) {
    const originalSetupMiddlewares = devServerConfig.setupMiddlewares;

    devServerConfig.setupMiddlewares = (middlewares, devServer) => {
      // Call original setup if exists
      if (originalSetupMiddlewares) {
        middlewares = originalSetupMiddlewares(middlewares, devServer);
      }

      // Setup health endpoints
      setupHealthEndpoints(devServer, healthPluginInstance);

      return middlewares;
    };
  }

  return devServerConfig;
};

// Emergent visual-edits disabled (removed watermark injection)

module.exports = webpackConfig;
