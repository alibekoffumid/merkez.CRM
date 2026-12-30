const fs = require('fs');
const http = require('http');
const https = require('https');
const path = require('path');

const filePath = path.join(__dirname, 'merkez-mobile.apk');
if (!fs.existsSync(filePath)) {
  console.error('APK file not found');
  process.exit(1);
}

const boundary = '----WebKitFormBoundary' + Math.random().toString(36).substring(2);
const stat = fs.statSync(filePath);

const head = Buffer.from(
  `--${boundary}\r\n` +
  `Content-Disposition: form-data; name="file"; filename="merkez-mobile.apk"\r\n` +
  `Content-Type: application/vnd.android.package-archive\r\n\r\n`
);
const tail = Buffer.from(`\r\n--${boundary}--\r\n`);

const req = https.request('https://tmpfiles.org/api/v1/upload', {
  method: 'POST',
  headers: {
    'Content-Type': `multipart/form-data; boundary=${boundary}`,
    'Content-Length': head.length + stat.size + tail.length,
  },
}, (res) => {
  let body = '';
  res.on('data', chunk => body += chunk);
  res.on('end', () => {
    try {
      const data = JSON.parse(body);
      if (data.status === 'success' && data.data && data.data.url) {
        // e.g. https://tmpfiles.org/12345/merkez-mobile.apk -> https://tmpfiles.org/dl/12345/merkez-mobile.apk
        const dlUrl = data.data.url.replace('tmpfiles.org/', 'tmpfiles.org/dl/');
        console.log('UPLOAD_SUCCESS:' + dlUrl);
      } else {
        console.error('Upload failed:', body);
      }
    } catch (e) {
      console.error('Parse error:', body);
    }
  });
});

req.on('error', (err) => {
  console.error('Request error:', err);
});

req.write(head);
const fileStream = fs.createReadStream(filePath);
fileStream.pipe(req, { end: false });
fileStream.on('end', () => {
  req.end(tail);
});
