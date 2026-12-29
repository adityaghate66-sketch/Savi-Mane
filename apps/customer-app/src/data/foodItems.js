// Re-exports the shared starter catalog so local sample mode, Stage 1 unit tests,
// and the Stage 3 backend seed all read the exact same 84 dishes.
const { foodItems } = require('@savimane/catalog-data');

module.exports = { foodItems };
