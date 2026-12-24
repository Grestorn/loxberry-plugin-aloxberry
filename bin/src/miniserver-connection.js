'use strict';

// Where the Miniserver is and which public key it uses.
//
// Both can change while the daemon runs: a new address in LoxBerry's
// Miniserver settings, a new CloudDNS address after the router got another
// public IP, or a replaced Miniserver behind the same address. Alexa commands
// follow by themselves, because the Perl helpers read LoxBerry's config on
// every call. The event connection has to ask again before it reconnects, and
// this class does that:
//
//   const connection = await MiniserverConnection.open({ log });
//   const { msConfig, publicKey } = await connection.next();
//
// The HTTP request for the public key is made only when the address changed or
// the last key exchange failed. Reconnecting to the same Miniserver must not
// put extra sockets on its small network stack.

const crypto = require('node:crypto');

const { load } = require('./miniserver-config');
const { fetchPublicKey } = require('./miniserver-probe');

// LoxBerry reports 0.0.0.0 when its CloudDNS lookup failed.
function hasAddress(msConfig) {
  return Boolean(msConfig && msConfig.host && msConfig.host !== '0.0.0.0');
}

class MiniserverConnection {
  constructor({ log, loadConfig = load, fetchKey = fetchPublicKey }) {
    this.log = log.child({ component: 'miniserver-connection' });
    this.loadConfig = loadConfig;
    this.fetchKey = fetchKey;
    this.current = null;      // { msConfig, publicKey } — always a matching pair
    this.fresh = false;       // true until the first next() after open()
    this.keyStale = false;
  }

  static async open(options) {
    const connection = new MiniserverConnection(options);
    const [msConfig] = await connection.loadConfig();
    await connection._use(msConfig);
    connection.fresh = true;
    return connection;
  }

  // Address and key for the next connection attempt. Throws only if a needed
  // public key could not be fetched; the caller's reconnect loop is the retry.
  async next() {
    if (this.fresh) {
      this.fresh = false;
      return this.current;
    }
    const msConfig = await this._readConfig();
    const from = this.current.msConfig.wsBase();
    const to = msConfig.wsBase();
    if (to !== from) this.log.info({ from, to }, 'miniserver address changed');
    if (to !== from || this.keyStale) await this._use(msConfig);
    return this.current;
  }

  // The key exchange failed: the Miniserver may have been replaced.
  keyRejected() {
    this.keyStale = true;
  }

  async _use(msConfig) {
    const publicKey = crypto.createPublicKey(await this.fetchKey(msConfig));
    this.current = { msConfig, publicKey };
    this.keyStale = false;
  }

  // An unreadable config or a failed CloudDNS lookup says nothing about the
  // Miniserver, so the last known address stays in use.
  async _readConfig() {
    try {
      const [msConfig] = await this.loadConfig();
      if (hasAddress(msConfig)) return msConfig;
      this.log.warn('LoxBerry has no miniserver address right now — keeping the last one');
    } catch (err) {
      this.log.warn({ err: err.message }, 'could not re-read the miniserver config — keeping the last one');
    }
    return this.current.msConfig;
  }
}

module.exports = { MiniserverConnection };
