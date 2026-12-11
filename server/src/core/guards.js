export async function requireUser(req, reply) {
  if (!req.user) {
    reply.code(401).send({ error: 'unauthorized' });
    return reply;
  }
  if (req.user.must_change_password && !req.routeOptions.config?.allowPendingPasswordChange) {
    reply.code(403).send({ error: 'password_change_required' });
    return reply;
  }
  if (!req.user.onboarded && !req.routeOptions.config?.allowPendingOnboarding) {
    reply.code(403).send({ error: 'onboarding_required' });
    return reply;
  }
}

export function requireRole(...roles) {
  return async function roleGuard(req, reply) {
    const res = await requireUser(req, reply);
    if (res) return res;
    if (!roles.includes(req.user.role)) {
      reply.code(403).send({ error: 'forbidden' });
      return reply;
    }
  };
}
