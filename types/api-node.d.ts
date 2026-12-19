// Minimal Node.js ambient declarations for type-checking Vercel serverless functions
// in `api/*.js` without installing @types/node at the zero-npm app root.

declare var __dirname: string;
declare var __filename: string;
declare var process: {
  env: Record<string, string | undefined>;
  cwd(): string;
};
declare var Buffer: any;

declare module 'fs' {
  const fs: any;
  export = fs;
}
declare module 'path' {
  const path: any;
  export = path;
}
declare module 'zlib' {
  const zlib: any;
  export = zlib;
}
declare module 'url' {
  const url: any;
  export = url;
}
declare module 'crypto' {
  const crypto: any;
  export = crypto;
}
declare module 'https' {
  const https: any;
  export = https;
}
declare module 'http' {
  const http: any;
  export = http;
}
declare module '*/_vendor/pdfjs/pdf.min.mjs' {
  const pdfjs: any;
  export = pdfjs;
}
