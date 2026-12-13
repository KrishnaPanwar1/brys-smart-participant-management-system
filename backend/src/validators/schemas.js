import { z } from 'zod';
import { ROLES } from '../middleware/rbac.js';

export const loginSchema = z.object({
  userId: z.string().trim().min(2).max(64),
  password: z.string().min(1).max(200),
});

export const setupInitialAdminSchema = z.object({
  userId: z
    .string()
    .trim()
    .min(3)
    .max(64)
    .regex(/^[a-zA-Z0-9._-]+$/),
  fullName: z.string().trim().min(2).max(150),
  password: z
    .string()
    .min(10, 'Password must be at least 10 characters')
    .max(200),
  email: z.string().email().optional().or(z.literal('')),
});

export const createUserSchema = z.object({
  userId: z
    .string()
    .trim()
    .min(3)
    .max(64)
    .regex(/^[a-zA-Z0-9._-]+$/),
  fullName: z.string().trim().min(2).max(150),
  email: z.string().email().optional().or(z.literal('')),
  mobile: z.string().trim().max(20).optional().or(z.literal('')),
  password: z.string().min(8).max(200),
  role: z.enum([ROLES.SUPER_ADMIN, ROLES.DELEGATE_AFFAIRS_TEAM]),
  assignedDeskId: z.string().uuid().nullable().optional(),
  canViewSensitiveDocs: z.boolean().optional(),
});

export const updateUserSchema = z.object({
  fullName: z.string().trim().min(2).max(150).optional(),
  email: z.string().email().optional().or(z.literal('')),
  mobile: z.string().trim().max(20).optional().or(z.literal('')),
  role: z.enum([ROLES.SUPER_ADMIN, ROLES.DELEGATE_AFFAIRS_TEAM]).optional(),
  assignedDeskId: z.string().uuid().nullable().optional(),
  canViewSensitiveDocs: z.boolean().optional(),
  isActive: z.boolean().optional(),
  newPassword: z.string().min(8).max(200).optional(),
  unlockAccount: z.boolean().optional(),
});

export const participantSchema = z.object({
  fullName: z.string().trim().min(2, 'Full name is required').max(200),
  dateOfBirth: z.string().optional().or(z.literal('')),
  gender: z
    .enum(['Male', 'Female', 'Other', 'Prefer not to say'])
    .default('Male'),
  mobile: z
    .string()
    .trim()
    .min(10, 'Valid mobile number required')
    .max(20),
  email: z.string().email().optional().or(z.literal('')),
  state: z.string().trim().min(2, 'State is required').max(100),
  district: z.string().trim().min(2, 'District is required').max(120),
  aadhaarNumber: z
    .string()
    .trim()
    .regex(/^(\d{12})?$/, 'Aadhaar must be 12 digits if provided')
    .optional()
    .or(z.literal('')),
  aadhaarCollectedConsent: z.boolean().optional(),
  accommodationRequired: z.boolean().default(false),
  reportingDate: z.string().optional().or(z.literal('')),
  reportingTime: z.string().trim().max(20).optional().or(z.literal('')),
  registrationCategory: z.string().trim().max(80).default('Delegate'),
  specialRequirements: z.string().trim().max(1000).optional().or(z.literal('')),
  adminRemarks: z.string().trim().max(1000).optional().or(z.literal('')),
  arrivalInfo: z.string().trim().max(500).optional().or(z.literal('')),
});

export const verificationStatusEnum = z.enum([
  'Pending',
  'Verified',
  'Mismatch',
  'Rejected',
  'Requires Review',
]);

export const identityVerificationSchema = z.object({
  nameMatched: z.boolean().optional(),
  photoMatched: z.boolean().optional(),
  dobMatched: z.boolean().optional(),
  aadhaarVisuallyInspected: z.boolean().optional(),
  identityStatus: verificationStatusEnum,
  identityRemarks: z.string().trim().max(1000).optional().or(z.literal('')),
});

export const markAttendanceSchema = z.object({
  participantId: z.string().uuid(),
  eventDay: z.coerce.number().int().min(1).max(3),
  status: z.enum(['Present', 'Late', 'Excused', 'Absent']).default('Present'),
  deskId: z.string().uuid().optional().nullable(),
  remarks: z.string().trim().max(500).optional().or(z.literal('')),
  clientSyncId: z.string().max(64).optional(),
});

export const correctAttendanceSchema = z.object({
  status: z.enum(['Present', 'Absent', 'Late', 'Excused']),
  reason: z
    .string()
    .trim()
    .min(5, 'A detailed correction reason (min 5 chars) is mandatory')
    .max(500),
});

export const deskSchema = z.object({
  code: z.string().trim().min(2).max(32),
  name: z.string().trim().min(2).max(100),
  location: z.string().trim().max(150).optional().or(z.literal('')),
  isActive: z.boolean().default(true),
});

export const roomSchema = z.object({
  roomNumber: z.string().trim().min(1).max(40),
  buildingOrWing: z.string().trim().max(100).optional().or(z.literal('')),
  genderRestriction: z.string().trim().max(32).default('Any'),
  capacity: z.coerce.number().int().min(1).max(50),
  notes: z.string().trim().max(500).optional().or(z.literal('')),
  isActive: z.boolean().default(true),
});

export const allocateRoomSchema = z.object({
  participantId: z.string().uuid(),
  roomId: z.string().uuid(),
  checkInStatus: z
    .enum(['Allocated', 'Checked In', 'Checked Out'])
    .default('Allocated'),
  remarks: z.string().trim().max(500).optional().or(z.literal('')),
});

export const arrivalUpdateSchema = z.object({
  reportingDate: z.string().optional().or(z.literal('')),
  reportingTime: z.string().trim().max(20).optional().or(z.literal('')),
  arrivalInfo: z.string().trim().max(500).optional().or(z.literal('')),
  accommodationRequired: z.boolean().optional(),
});
