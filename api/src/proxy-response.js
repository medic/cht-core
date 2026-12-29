const _ = require('lodash');
const audit = require('@medic/audit');
const logger = require('@medic/logger');
const asyncLocalStorage = require('./services/async-storage');
const serverUtils = require('./server-utils');

const copyProxyHeaders = (proxyRes, res) => {
  if (!res.headersSent) {
    res.statusCode = proxyRes.statusCode;
    if (proxyRes.statusMessage) {
      res.statusMessage = proxyRes.statusMessage;
    }

    _.each(proxyRes.headers, (value, key) => {
      if (value !== undefined) {
        res.setHeader(String(key).trim(), value);
      }
    });
  }
};

/**
 * Sends the JSON body of a proxied CouchDB response to the client.
 * The headers are copied only once the body has been parsed. If it isn't valid JSON the client gets a server error,
 * and the original headers (such as Content-Length) would not match that body.
 */
const sendJsonResponse = (proxyRes, req, res) => {
  const chunks = [];
  proxyRes.on('data', data => chunks.push(data));

  proxyRes.on('end', () => {
    let body;
    try {
      body = JSON.parse(Buffer.concat(chunks).toString());
    } catch (err) {
      logger.error('Invalid JSON in the CouchDB response to %s, status %d', req.method, proxyRes.statusCode);
      return serverUtils.serverError(err, req, res);
    }

    copyProxyHeaders(proxyRes, res);
    if (res.interceptResponse) {
      body = res.interceptResponse(req, res, body);
    }
    res.json(body);

    audit.expressCallback(req, body, asyncLocalStorage.getRequest());
  });
};

module.exports = {
  copyProxyHeaders,
  sendJsonResponse,
};
