export type UserRole = 'student' | 'teacher' | 'manager' | 'admin';
export type UserAccountStatus = 'active' | 'disabled';

export interface PendingRoleInvite {
  id: string;
  email: string;
  role: UserRole;
  department: BspiDepartmentName;
  assigned_by: string;
  assigned_by_email?: string;
  created_at?: string;
}

export const BSPI_DEPARTMENTS = [
  'Computer Science & Technology',
  'Electrical Technology',
  'Mechanical Technology',
  'Automobile Technology',
  'Construction Technology',
  'Civil (Wood) Technology',
] as const;

export type BspiDepartmentName = (typeof BSPI_DEPARTMENTS)[number];
export const DEPARTMENTS = BSPI_DEPARTMENTS;

export type BtebSubjectCategory = 'Core' | 'Related' | 'Attachment';

export interface BtebSubjectItem {
  code: string;
  nameEn: string;
  nameBn: string;
  credits: number;
  category: BtebSubjectCategory;
}

export interface TechnologyBooklist {
  department: BspiDepartmentName;
  nameBn: string;
  techCode: string;
  shortCode: string;
  booklistUrl: string;
  semesterNotes?: Partial<Record<SemesterType, string>>;
  semesters: Record<SemesterType, BtebSubjectItem[]>;
}

export const SHIFTS = ['1st Shift', '2nd Shift'] as const;
export type ShiftType = (typeof SHIFTS)[number];

export const FACULTY_SHIFTS = [
  '1st Shift',
  '2nd Shift',
  'Both Shifts',
] as const;
export type FacultyShiftType = (typeof FACULTY_SHIFTS)[number];

export type FacultyVerificationStatus = 'pending' | 'verified';

export const SEMESTERS = [
  '1st Semester',
  '2nd Semester',
  '3rd Semester',
  '4th Semester',
  '5th Semester',
  '6th Semester',
  '7th Semester',
  '8th Semester',
] as const;
export type SemesterType = (typeof SEMESTERS)[number];

export const BLOOD_GROUPS = [
  'A+',
  'A-',
  'B+',
  'B-',
  'O+',
  'O-',
  'AB+',
  'AB-',
] as const;

export const TEACHER_DESIGNATIONS = [
  'Chief Instructor',
  'Senior Instructor',
  'Instructor',
  'Junior Instructor',
  'Workshop Super',
  'Guest Teacher',
] as const;

export const NOTICE_CATEGORIES = [
  'Academic',
  'Exam',
  'Admission',
  'Stipend/Upobritti',
  'General',
] as const;
export type NoticeCategory = (typeof NOTICE_CATEGORIES)[number];

export const WEEKDAYS = [
  'Sunday',
  'Monday',
  'Tuesday',
  'Wednesday',
  'Thursday',
  'Saturday',
  'Friday',
] as const;

export interface UserProfile {
  uid: string;
  full_name: string;
  role: UserRole;
  status?: UserAccountStatus;
  department: string;
  shift?: ShiftType;
  semester?: SemesterType;
  bookmarked_notices?: string[];
  email: string;
  created_at?: string;
}

export interface Notice {
  id: string;
  title: string;
  content: string;
  image_url?: string;
  category: NoticeCategory;
  is_urgent: boolean;
  created_by: string;
  author_name: string;
  author_role: UserRole;
  author_department: string;
  created_at: string;
}

export interface NoticeSummary {
  summary: string;
  keyPoints: string[];
  actionItems: string[];
}

export interface ClassRoutine {
  id: string;
  day: string;
  time_slot: string;
  subject: string;
  teacher_name: string;
  room: string;
  department: string;
  shift: ShiftType;
  semester: SemesterType;
  created_by: string;
  created_at?: string;
}

export interface StudyNoteMeta {
  id: string;
  title: string;
  subject: string;
  department: string;
  fileName: string;
  mimeType: string;
  fileSize: number;
  uploadedBy: string;
  uploaderName: string;
  createdAt: string;
}

export interface LostFoundReport {
  id: string;
  type: 'lost' | 'found';
  status: 'open' | 'resolved';
  title: string;
  category: string;
  description: string;
  location: string;
  contactInfo: string;
  createdBy: string;
  reporterName: string;
  createdAt: string;
}

export interface CampusStudentRecord {
  id: string;
  full_name: string;
  roll_number: string;
  registration_number?: string;
  department: BspiDepartmentName;
  shift: ShiftType;
  semester: SemesterType;
  batch?: string;
  section?: string;
  contact_email?: string;
  phone?: string;
  session?: string;
  blood_group?: string;
  bio?: string;
  photo_url?: string;
  linked_uid?: string;
  created_by: string;
  created_at?: string;
}

export interface StudentPrivateInfo {
  registration_number?: string;
  contact_email?: string;
  phone?: string;
  blood_group?: string;
  bio?: string;
  created_by?: string;
  created_at?: string;
  updated_at?: string;
}

export interface CampusFacultyRecord {
  id: string;
  full_name: string;
  designation: string;
  department: BspiDepartmentName;
  shift: FacultyShiftType;
  is_guest_teacher?: boolean;
  contact_phone?: string;
  contact_email?: string;
  qualification?: string;
  subjects?: string;
  bio?: string;
  photo_url?: string;
  verification_status?: FacultyVerificationStatus;
  created_by: string;
  created_at?: string;
}

export type AuditLogAction =
  | 'role_change'
  | 'user_disable'
  | 'user_enable'
  | 'user_delete'
  | 'bulk_import_students'
  | 'bulk_import_faculty'
  | 'record_delete'
  | 'pending_invite_create'
  | 'invite_revoke'
  | 'teacher_approve'
  | 'complaint_status_update';

export interface AuditLogEntry {
  id: string;
  action: AuditLogAction;
  actor_uid: string;
  actor_name: string;
  actor_email: string;
  target_label: string;
  details: string;
  created_at?: string;
}

export const COMPLAINT_CATEGORIES = [
  'ক্লাস ও রুটিন',
  'ল্যাব ও ইকুইপমেন্ট',
  'হোস্টেল ও ক্যাম্পাস সুবিধা',
  'প্রশাসনিক সেবা',
  'নিরাপত্তা ও শৃঙ্খলা',
  'পরামর্শ / অন্যান্য',
] as const;
export type ComplaintCategory = (typeof COMPLAINT_CATEGORIES)[number];

export const COMPLAINT_STATUSES = ['pending', 'in_review', 'resolved'] as const;
export type ComplaintStatus = (typeof COMPLAINT_STATUSES)[number];

export interface ComplaintRecord {
  id: string;
  tracking_id: string;
  category: ComplaintCategory;
  subject: string;
  description: string;
  is_anonymous: boolean;
  status: ComplaintStatus;
  admin_remark?: string;
  submitted_by_uid?: string;
  submitted_by_name?: string;
  submitted_by_roll?: string;
  submitted_by_email?: string;
  submitted_by_department?: string;
  created_at: string;
  updated_at?: string;
}

export interface ComplaintStatusRecord {
  tracking_id: string;
  status: ComplaintStatus;
  admin_remark?: string;
  updated_at?: string;
}

export type ActiveTab =
  | 'overview'
  | 'student-directory'
  | 'teacher-directory'
  | 'notices'
  | 'routines'
  | 'directory'
  | 'assistant'
  | 'notes'
  | 'lost-found'
  | 'complaint-box'
  | 'teacher-panel'
  | 'admin-panel';
