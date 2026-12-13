export const ROLES = {
  SUPER_ADMIN: 'SUPER_ADMIN',
  DELEGATE_AFFAIRS_TEAM: 'DELEGATE_AFFAIRS_TEAM',
};

export const PERMISSIONS = {
  PARTICIPANTS_VIEW: [ROLES.SUPER_ADMIN, ROLES.DELEGATE_AFFAIRS_TEAM],
  PARTICIPANTS_CREATE_EDIT: [ROLES.SUPER_ADMIN],
  PARTICIPANTS_UPLOAD_DOCS: [ROLES.SUPER_ADMIN],
  PARTICIPANTS_DELETE: [ROLES.SUPER_ADMIN],
  VERIFICATION_MANAGE: [ROLES.SUPER_ADMIN, ROLES.DELEGATE_AFFAIRS_TEAM],
  ATTENDANCE_MARK: [ROLES.SUPER_ADMIN, ROLES.DELEGATE_AFFAIRS_TEAM],
  ATTENDANCE_CORRECT: [ROLES.SUPER_ADMIN],
  HOSPITALITY_MANAGE: [ROLES.SUPER_ADMIN, ROLES.DELEGATE_AFFAIRS_TEAM],
  REPORTS_VIEW_EXPORT: [ROLES.SUPER_ADMIN],
  USERS_MANAGE: [ROLES.SUPER_ADMIN],
  DESKS_MANAGE: [ROLES.SUPER_ADMIN],
  SETTINGS_MANAGE: [ROLES.SUPER_ADMIN],
  AUDIT_LOGS_VIEW: [ROLES.SUPER_ADMIN],
};

export function canViewDocument(user, _docType) {
  if (!user) return false;
  return (
    user.role === ROLES.SUPER_ADMIN ||
    user.role === ROLES.DELEGATE_AFFAIRS_TEAM
  );
}

export function canDownloadDocument(user, _docType) {
  if (!user) return false;
  return user.role === ROLES.SUPER_ADMIN;
}

export function requireRoles(...roles) {
  const flatRoles = roles.flat();
  return (req, res, next) => {
    if (!req.user) {
      return res.status(401).json({ error: 'Authentication required' });
    }
    if (!flatRoles.includes(req.user.role)) {
      return res.status(403).json({
        error: 'Insufficient permissions for this action',
      });
    }
    next();
  };
}
