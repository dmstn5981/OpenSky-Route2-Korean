"use strict";
// Every finished answer comes back to the model once. These helpers let the
// synthetic models of the checks say that nothing is missing.
const { reasons } = require("../core/asks.cjs");
const mark = reasons.check.why.slice(0, 50);
module.exports = {
  checks: (req) => JSON.stringify(req.messages).includes(mark),
  same: { action: "result", text: "same" },
};
