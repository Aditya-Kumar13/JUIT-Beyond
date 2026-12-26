
const js = require("@eslint/js");
const globals = require("globals");

module.exports = [
    // Ignore generated and dependency folders
    {
        ignores: [
            "**/node_modules/**",
            "**/dist/**",
            "**/build/**",
            "**/coverage/**"
        ]
    },

    // Base recommended JavaScript rules
    js.configs.recommended,

    // Frontend JavaScript
    {
        files: ["client/src/**/*.js", "client/*.js"],

        languageOptions: {
            ecmaVersion: "latest",
            sourceType: "module",
            globals: {
                ...globals.browser
            }
        },

        rules: {
            "no-unused-vars": "warn",
            "no-undef": "error",
            "no-console": "off"
        }
    },

    // Backend JavaScript
    {
        files: ["server/**/*.js"],

        languageOptions: {
            ecmaVersion: "latest",
            sourceType: "module",
            globals: {
                ...globals.node
            }
        },

        rules: {
            "no-unused-vars": "warn",
            "no-undef": "error",
            "no-console": "off"
        }
    },

    // Scripts and tests using Node.js
    {
        files: [
            "scripts/**/*.mjs",
            "client/tests/**/*.js",
            "server/test/**/*.js"
        ],

        languageOptions: {
            ecmaVersion: "latest",
            sourceType: "module",
            globals: {
                ...globals.node,
                ...globals.browser
            }
        }
    }
];
