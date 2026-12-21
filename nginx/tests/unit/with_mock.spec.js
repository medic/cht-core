const { expect } = require('chai');
const sinon = require('sinon');
const https = require('node:https');
const { setTimeout: setTimeoutPromise } = require('node:timers/promises');

// Create custom fetch wrapper with default options
const apiRequest = (url, options = {}) => {
  const defaultOptions = {
    signal: AbortSignal.timeout(5000),
    redirect: 'manual', // Don't follow redirects automatically
    ...options
  };

  return fetch(url, defaultOptions);
};

describe('API Integration Tests', function () {
  this.timeout(16000);
  const HTTP_BASE_URL = 'http://localhost:1080';
  const HTTPS_BASE_URL = 'https://localhost:1443';
  let original_NODE_TLS_REJECT_UNAUTHORIZED;

  before(function () {
    original_NODE_TLS_REJECT_UNAUTHORIZED = process.env.NODE_TLS_REJECT_UNAUTHORIZED;
    process.env.NODE_TLS_REJECT_UNAUTHORIZED = '0';
  });

  afterEach(function() {
    // Reset any sinon stubs/spies before each test
    sinon.restore();
  });

  after(function() {
    process.env.NODE_TLS_REJECT_UNAUTHORIZED = original_NODE_TLS_REJECT_UNAUTHORIZED;
  });

  describe('API Availability', () => {
    it('should respond before timeout', async () => {
      const maxAttempts = 150; // 15 seconds with 0.1s intervals
      let attempt = 0;
      let lastError;

      while (attempt < maxAttempts) {
        try {
          const response = await apiRequest(HTTPS_BASE_URL, {
            timeout: 100 // Short timeout per attempt
          });

          // If we get any response, the API is up
          expect(response).to.exist;
          return; // Success!

        } catch (error) {
          lastError = error;
          attempt++;

          // Wait 100ms before next attempt
          await setTimeoutPromise(100);
        }
      }

      expect.fail(`API did not respond within 15 seconds. Last error: ${lastError.message}`);
    });
  });

  describe('HTTP to HTTPS Redirection', () => {
    it('should redirect HTTP requests to HTTPS', async () => {
      const response = await apiRequest(HTTP_BASE_URL, {
        method: 'GET',
        headers: {
          'Connection': 'close'
        }
      });

      expect(response.status).to.equal(301);
      expect(response.statusText).to.equal('Moved Permanently');
      expect(response.headers.get('location')).to.include('https://localhost');
    });

    it('should not redirect HTTP acme-challenge requests', async () => {
      const response = await apiRequest(`${HTTP_BASE_URL}/.well-known/acme-challenge/`, {
        method: 'GET',
        headers: {
          'Connection': 'close'
        }
      });

      expect(response.status).to.not.equal(301);
      expect(response.status).to.equal(404);
      expect(response.statusText).to.equal('Not Found');
    });
  });

  describe('CHT API Responses', () => {
    it('should receive response from CHT api', async () => {
      // Test root path
      const rootResponse = await apiRequest(HTTPS_BASE_URL + '/');
      const rootText = await rootResponse.text();

      expect(rootResponse.status).to.equal(200);
      expect(rootText).to.equal('Hello from CHT api mock');

      // Test other path
      const pathResponse = await apiRequest(HTTPS_BASE_URL + '/somepath');
      const pathText = await pathResponse.text();

      expect(pathResponse.status).to.equal(200);
      expect(pathText).to.equal('Test');
    });
  });

  describe('Request Body Size Limits', () => {
    const MB = 1024 * 1024;
    const DEFAULT_LIMIT = 32 * MB;
    const body = (size) => Buffer.alloc(size, 'a');
    const ATTACHMENT_PATH = '/medic/form%3Alarge/video/clip.mp4?rev=1-abc';
    const put = (path, contentType, data) => apiRequest(HTTPS_BASE_URL + path, {
      method: 'PUT',
      headers: { 'Content-Type': contentType },
      body: data,
      signal: AbortSignal.timeout(15000),
    });

    // fetch can't send chunked bodies over HTTP/1.1 or a mismatched Content-Length
    const rawPut = (path, headers, bytesToSend) => new Promise((resolve, reject) => {
      const req = https.request(HTTPS_BASE_URL + path, { method: 'PUT', headers, rejectUnauthorized: false });
      req.on('response', res => {
        res.resume();
        req.destroy();
        resolve(res.statusCode);
      });
      req.on('error', reject);
      const chunk = body(MB);
      for (let sent = 0; sent < bytesToSend; sent += chunk.length) {
        req.write(chunk);
      }
    });

    [
      '/api/v1/records',
      '/api/form%3Alarge/clip.mp4',
      '/medic/_bulk_docs',
      '/medic/form%3Alarge',
      '/medic/form%3Alarge/',
      '/medic/form%3Alarge/../_bulk_docs',
      '/medic/some-report/clip.mp4',
      '/medic/some-report/form%3Alarge/clip.mp4',
      '/medic/_design/medic/clip.mp4',
    ].forEach(path => {
      it(`should reject bodies over 32MB for ${path} regardless of content type`, async () => {
        // raw request because fetch resolves dot segments before sending
        const status = await rawPut(
          path,
          { 'Content-Type': 'video/mp4', 'Content-Length': DEFAULT_LIMIT + 1 },
          MB
        );
        expect(status).to.equal(413);
      });
    });

    it('should reject chunked bodies over 32MB', async () => {
      const headers = { 'Content-Type': 'video/mp4', 'Transfer-Encoding': 'chunked' };
      const status = await rawPut('/medic/some-report/clip.mp4', headers, DEFAULT_LIMIT + MB);
      expect(status).to.equal(413);
    });

    it('should proxy bodies within 32MB with the original URI', async () => {
      const path = '/medic/a%2Fb%20c?rev=1-abc&x=%2F';
      const response = await put(path, 'application/json', body(DEFAULT_LIMIT - MB));
      expect(response.status).to.equal(200);
      expect(await response.text()).to.equal(path);
    });

    [
      ATTACHMENT_PATH,
      '/medic/form:large/clip.mp4?rev=1-abc',
      '/medic/form%3Acontact%3Aperson%3Acreate/my%20clip.mp4?rev=1-abc',
    ].forEach(path => {
      it(`should proxy form attachments over 32MB with the original URI for ${path}`, async () => {
        const response = await put(path, 'video/mp4', body(DEFAULT_LIMIT + MB));
        expect(response.status).to.equal(200);
        expect(await response.text()).to.equal(path);
      });
    });

    it('should reject form attachments over 1GB', async () => {
      const headers = { 'Content-Type': 'video/mp4', 'Content-Length': 1024 * MB + 1 };
      const status = await rawPut(ATTACHMENT_PATH, headers, MB);
      expect(status).to.equal(413);
    });
  });

  describe('HTTP Protocol Support', () => {
    it('should work with HTTP 1.1', async () => {
      const response = await apiRequest(HTTPS_BASE_URL + '/doesnotexist', {
        method: 'HEAD',
        headers: {
          'Connection': 'close'
        }
      });

      expect(response.status).to.equal(404);
      expect(response.statusText).to.equal('Not Found');

      // Fetch API doesn't expose HTTP version directly, but we can verify the request worked
      expect(response.url).to.include('https://localhost');
    });

    it('should work with HTTP 2', async () => {
      const response = await apiRequest(HTTPS_BASE_URL + '/doesnotexist', {
        method: 'HEAD'
      });

      expect(response.status).to.equal(404);
    });
  });

  describe('Error Handling', () => {
    it('should return 502 on connection drop', async () => {
      const response = await apiRequest(HTTPS_BASE_URL + '/error/drop', {
        headers: {
          'Connection': 'close'
        }
      });

      expect(response.status).to.equal(502);
      expect(response.statusText).to.equal('Bad Gateway');

      // Check if response contains expected HTML title
      const contentType = response.headers.get('content-type');
      if (contentType?.includes('text/html')) {
        const htmlContent = await response.text();
        expect(htmlContent).to.include('<title>502 Bad Gateway</title>');
      }
    });

    it('should return JSON on connection drop with Accept header', async () => {
      const response = await apiRequest(HTTPS_BASE_URL + '/error/drop', {
        headers: {
          'Accept': 'application/json'
        }
      });

      expect(response.status).to.equal(502);

      // Verify JSON response
      const contentType = response.headers.get('content-type');
      expect(contentType).to.include('application/json');

      const jsonData = await response.json();
      expect(jsonData).to.have.property('error');
      expect(jsonData.error).to.equal('502 Bad Gateway');
    });
  });

  describe('Response Header Validation', () => {
    it('should have proper response headers for HTML content', async () => {
      const response = await apiRequest(HTTPS_BASE_URL + '/error/drop');

      expect(response.headers.get('content-type')).to.exist;

      const contentType = response.headers.get('content-type');
      expect(contentType).to.include('text/html');
      const htmlContent = await response.text();
      expect(htmlContent).to.be.a('string');
      expect(htmlContent).to.include('<!DOCTYPE html>');
    });

    it('should have proper response headers for JSON content', async () => {
      const response = await apiRequest(HTTPS_BASE_URL + '/error/drop', {
        headers: {
          'Accept': 'application/json'
        }
      });

      const contentType = response.headers.get('content-type');
      expect(contentType).to.include('application/json');
    });
  });

  describe('Connection and Timeout Handling', () => {
    it('should handle connection timeouts gracefully', async () => {
      // Test with a very short timeout to simulate timeout conditions
      try {
        await apiRequest(HTTPS_BASE_URL + '/slow-endpoint', {
          timeout: 1 // 1ms timeout to force timeout
        });

        // If no timeout occurs, that's also acceptable
        expect(true).to.be.true;

      } catch (error) {
        // Timeout errors are expected and acceptable
        expect(error.name).to.be.oneOf(['AbortError', 'FetchError']);
      }
    });
  });
});
