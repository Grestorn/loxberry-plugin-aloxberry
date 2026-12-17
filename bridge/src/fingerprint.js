'use strict';

const { createHash } = require('crypto');

// userId is a routing/identity token whose secrecy the anti-hijack
// protection depends on — never log it raw (P0 #5 / #13). A short,
// non-reversible fingerprint still lets an operator correlate the log
// lines for one plugin.
function fp(userId) {
  if (typeof userId !== 'string' || userId.length === 0) return '-';
  return createHash('sha256').update(userId).digest('hex').slice(0, 8);
}

module.exports = { fp };
