const http = require('http');
const fs = require('fs');
const path = require('path');

const server = http.createServer((req, res) => {
  const filePath = path.join(__dirname, 'merkez-mobile.apk');
  if (req.url === '/merkez-mobile.apk' || req.url === '/') {
    if (!fs.existsSync(filePath)) {
      res.writeHead(404);
      return res.end('File not found');
    }
    const stat = fs.statSync(filePath);
    res.writeHead(200, {
      'Content-Type': 'application/vnd.android.package-archive',
      'Content-Length': stat.size,
      'Content-Disposition': 'attachment; filename="merkez-mobile.apk"'
    });
    fs.createReadStream(filePath).pipe(res);
  } else {
    res.writeHead(404);
    res.end('Not found');
  }
});

server.listen(8088, '0.0.0.0', () => {
  console.log('APK Server listening on http://0.0.0.0:8088');
});
