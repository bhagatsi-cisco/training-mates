import fs from 'node:fs';
import path from 'node:path';
import fastifyStatic from '@fastify/static';

export default async function pageRoutes(app) {
  const root = app.config.webDist;
  if (!fs.existsSync(path.join(root, 'index.html'))) {
    app.log.warn(`Web build not found at ${root}. Run "npm run build" (or use the Vite dev server).`);
    return;
  }

  // Only hashed build assets are served statically; HTML pages go through the guarded routes below.
  await app.register(fastifyStatic, {
    root: path.join(root, 'assets'),
    prefix: '/assets/',
    index: false,
    setHeaders(reply, filePath) {
      let policy = 'public, max-age=86400';
      if (filePath.endsWith('.html')) policy = 'no-store';
      else if (filePath.includes(`${path.sep}assets${path.sep}`)) policy = 'public, max-age=31536000, immutable';
      reply.header('Cache-Control', policy);
    },
  });

  const page = (reply, file) => reply.sendFile(file, root);
  const ready = (req) => req.user && !req.user.must_change_password;

  app.get('/favicon.svg', (req, reply) => reply.sendFile('favicon.svg', root));

  app.get('/', (req, reply) => {
    if (ready(req)) return reply.redirect(req.user.role === 'admin' && req.user.onboarded ? '/admin' : '/classroom');
    return page(reply, 'index.html');
  });
  app.get('/classroom', (req, reply) => (ready(req) ? page(reply, 'classroom.html') : reply.redirect('/')));
  app.get('/profile', (req, reply) => (ready(req) && req.user.onboarded ? page(reply, 'profile.html') : reply.redirect('/')));
  app.get('/admin', (req, reply) => (ready(req) && req.user.role === 'admin' && req.user.onboarded ? page(reply, 'admin.html') : reply.redirect('/')));
}
