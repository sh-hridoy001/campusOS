# CampusOS (BSPI Kaptai) — Sidebar Navigation ও Dedicated Campus Directory আর্কিটেকচার আপগ্রেড প্ল্যান

এই প্ল্যানে CampusOS পোর্টালের Sidebar Navigation-কে রোল-ভিত্তিক ৫টি পরিষ্কার সেকশনে পুনর্গঠন, আলাদা Dedicated **শিক্ষার্থী ডিরেক্টরি** ও **শিক্ষক ডিরেক্টরি** পেজ তৈরি, **Batch ও Section** সাপোর্ট যুক্ত করা এবং শিক্ষার্থীদের সংবেদনশীল ব্যক্তিগত তথ্য (PII) নিরাপদ রাখতে Firestore Rules-এ প্রাইভেসি হার্ডেনিং করার পূর্ণাঙ্গ নকশা দেওয়া হয়েছে।

---

## User Review & Critical Decisions

> [!IMPORTANT]
> **গুরুত্বপূর্ণ ডিজাইন ও নিরাপত্তা সিদ্ধান্ত (কোড শুরু করার আগে অনুমোদন প্রয়োজন):**
>
> ১. **শিক্ষার্থীদের সংবেদনশীল তথ্য (PII) সুরক্ষা কৌশল (প্রস্তাবিত: Private Subcollection Isolation):**
> বর্তমানে `campus_students` কালেকশনের ভেতরেই `phone`, `contact_email`, `registration_number`, `blood_group` এবং `bio` (ঠিকানা) সংরক্ষিত আছে এবং সাইন-ইন করা যেকোনো `student` পুরো ডকুমেন্ট পড়তে পারে। শুধু UI বা Modal থেকে হাইড করলে ব্রাউজার নেটওয়ার্ক ট্যাব বা Firestore API দিয়ে অন্য শিক্ষার্থী সেই তথ্য দেখে ফেলতে পারবে।
> - **আমাদের প্রস্তাব:** আলাদা কোনো নতুন টপ-লেভেল কালেকশন না বানিয়ে বিদ্যমান `campus_students/{studentId}` ডকুমেন্টে শুধুমাত্র পাবলিক ডিরেক্টরি ফিল্ড (`full_name`, `roll_number`, `department`, `shift`, `semester`, `batch`, `section`, `session`, `photo_url`) রাখা হবে এবং সংবেদনশীল ফিল্ডগুলো (`phone`, `contact_email`, `registration_number`, `blood_group`, `bio`) রাখা হবে এর ভেতরের একটি প্রাইভেট সাব-কালেকশনে (`campus_students/{studentId}/private/info`)। ফলে `firestore.rules` নিজেই নিশ্চিত করবে যে সাধারণ `student` কখনো অন্য কারও ব্যক্তিগত নম্বর/ইমেইল/রেজিস্ট্রেশন পড়তে পারবে না—শুধুমাত্র `admin`, `teacher` ও সংশ্লিষ্ট শিক্ষার্থী নিজের তথ্য দেখতে পারবে। পুরোনো ডকুমেন্টের ক্ষেত্রেও UI ও অ্যাডমিন সেভ-এ ব্যাকওয়ার্ড-কম্প্যাটিবল ফ্যালব্যাক রাখা হবে।
>
> ২. **শিক্ষক ডিরেক্টরিতে অফিশিয়াল যোগাযোগ তথ্য:**
> Dedicated Teacher Profile Modal-এ শিক্ষকদের অফিশিয়াল ক্যাম্পাস যোগাযোগ (`contact_email`, `contact_phone`, `qualification`, `subjects`) সাইন-ইন করা সব ক্যাম্পাস মেম্বারের জন্য দৃশ্যমান রাখা হবে নাকি শুধু `admin`/`teacher`-এর জন্য সীমাবদ্ধ থাকবে? **প্রস্তাবিত ডিফল্ট:** শিক্ষকদের অফিশিয়াল ইমেইল ও ক্যাম্পাস ফোন নম্বর লগইন করা শিক্ষার্থী ও সহকর্মীদের জন্য দৃশ্যমান থাকবে (ব্যক্তিগত ঠিকানা বা অননুমোদিত ডেটা ছাড়াই)।

---

## 1. Overview & Core Concept

- **What It Does:**
  CampusOS-এর বর্তমান একীভূত "ক্যাম্পাস ডিরেক্টরি" ও রোল-নির্দিষ্ট সাইডবারকে একটি পরিষ্কার, প্রফেশনাল ক্যাম্পাস নেভিগেশন ও ডিরেক্টরি আর্কিটেকচারে রূপান্তর করা হবে। সাইডবারে থাকবে স্পষ্ট ৫টি সেকশন (**Administration**, **Campus**, **Campus Directory** যেখানে এক্সপ্যান্ডেবল **শিক্ষার্থী** ও **শিক্ষক** সাব-মেনু থাকবে, **Resources**, ও **Account**), এবং ক্লিক করলে সম্পূর্ণ আলাদা ও ফিল্টার-সমৃদ্ধ দুটি ডেডিকেটেড পেজ খুলবে।
- **Target Audience / Persona:**
  - **Student:** নিজ ডিপার্টমেন্ট, সেমিস্টার, শিফট, ব্যাচ ও রোল সিরিয়াল অনুযায়ী সহপাঠী খুঁজে পাবে (অন্যদের ব্যক্তিগত ফোন/ঠিকানা ছাড়াই) এবং শিক্ষকদের ডিপার্টমেন্ট/শিফটভিত্তিক তথ্য ও প্রোফাইল দেখতে পাবে।
  - **Teacher:** নিজস্ব ম্যানেজমেন্ট ওয়ার্কস্পেস ব্যবহারের পাশাপাশি শিক্ষার্থীদের পূর্ণ ডিরেক্টরি ও অনুমোদিত বায়োডাটা দেখতে পারবে।
  - **Admin:** সম্পূর্ণ অ্যাডমিন কন্ট্রোল সেন্টার, ব্যাচ/সেকশনসহ শিক্ষার্থী ও শিক্ষক ম্যানেজমেন্ট, CSV/Excel ইম্পোর্ট এবং পূর্ণ বায়োডাটা অ্যাক্সেস পাবে।
- **Key Value:**
  সাইডবার জগাখিচুড়ি মুক্ত থাকবে, মোবাইল ও ডেস্কটপে দ্রুত নেভিগেশন পাওয়া যাবে, BSPI-এর ৬টি নির্দিষ্ট টেকনোলজি অনুযায়ী শিক্ষার্থী/শিক্ষক খোঁজা সহজ হবে এবং ব্যক্তিগত তথ্য ফাঁসের ঝুঁকি দূর হবে।

---

## 2. User Experience & Visual Design

### Key User Flows

1. **Role-Aware Sidebar Navigation Flow:**
   - ব্যবহারকারী লগইন করলে তার টোকেন-ভেরিফায়েড রোল (`admin`, `teacher`, `student`) অনুযায়ী সাইডবারের সেকশনগুলো রেন্ডার হবে:
     - **Administration / Management** (শুধু `admin` এবং `teacher`-এর জন্য দৃশ্যমান; `student`-এর জন্য সম্পূর্ণ হাইড):
       - Admin: `অ্যাডমিন প্যানেল`, `নোটিশ ম্যানেজমেন্ট`, `রুটিন ম্যানেজমেন্ট`
       - Teacher: `শিক্ষক প্যানেল`, `নোটিশ ম্যানেজমেন্ট`, `রুটিন ম্যানেজমেন্ট`
     - **Campus:** `ক্যাম্পাস ওভারভিউ`, `নোটিশ বোর্ড`, `ক্লাস রুটিন`
     - **Campus Directory (Expandable Menu):** ক্লিক করলে মসৃণভাবে এক্সপ্যান্ড/কলাপ্স হবে (ডিফল্টভাবে কোনো শিক্ষার্থীর বা শিক্ষকের নাম সাইডবারে লিস্ট করা হবে না):
       - `শিক্ষার্থী ডিরেক্টরি` (Student Directory পেজ ওপেন করবে)
       - `শিক্ষক ডিরেক্টরি` (Teacher Directory পেজ ওপেন করবে)
     - **Resources:** `বুকলিস্ট ও BTEB প্রবিধান ২০২২`, `PDF নোটস`, `AI অ্যাসিস্ট্যান্ট`, `হারানো ও পাওয়া`
     - **Account (Bottom Section):** `আমার প্রোফাইল`, `আমার বায়োডাটা`, `লগ আউট`
   - **Mobile & Tablet Experience:**
     - মোবাইল Drawer-এ একই ৫টি সেকশন ও এক্সপ্যান্ডেবল `Campus Directory` সাব-মেনু থাকবে।
     - Bottom Navigation Bar-এ রোল অনুযায়ী সবচেয়ে প্রয়োজনীয় ৫টি কুইক ট্যাব থাকবে (যেমন শিক্ষার্থীর জন্য: `হোম`, `রুটিন`, `শিক্ষার্থী`, `শিক্ষক`, `AI চ্যাট`; অ্যাডমিন/শিক্ষকের জন্য প্যানেল, হোম, শিক্ষার্থী, শিক্ষক, নোটিশ)।

2. **Dedicated Student Directory Page (`student-directory`):**
   - **Technology Grouping & Tabs:** শুধুমাত্র BSPI-এর নির্ধারিত ৬টি টেকনোলজি—`Computer Science & Technology (85)`, `Electrical Technology (67)`, `Mechanical Technology (70)`, `Automobile Technology (62)`, `Construction Technology (88)`, `Civil (Wood) Technology (65)` (কখনোই আলাদা `Civil` নয়)—এর ট্যাব বা সিলেক্টর বার থাকবে।
   - **Multi-Filter Toolbar:** এক লাইনের পরিচ্ছন্ন কন্ট্রোলে থাকবে:
     - **Semester:** ১ম–৮ম সেমিস্টার
     - **Shift:** ১ম শিফট / ২য় শিফট
     - **Batch:** ডাইনামিক ব্যাচ ফিল্টার (রেকর্ডে থাকা ব্যাচ বা সেশন অনুযায়ী)
     - **Section:** সেকশন ফিল্টার (যেমন A, B, C বা রেকর্ডে থাকা সেকশন)
     - **Live Search:** নাম বা বোর্ড রোল নম্বর দিয়ে তাৎক্ষণিক সার্চ
     - **Card / Table View Toggle:** ভিজ্যুয়াল কার্ড গ্রিড এবং কমপ্যাক্ট ডেটা টেবিল ভিউয়ের মধ্যে সুইচ
   - **Sorting & Privacy:**
     - রোল নম্বর সবসময় সংখ্যাসূচক উর্ধ্বক্রমে (`numeric ascending`) সাজানো থাকবে এবং `tabular-nums` ফন্টে দেখাবে।
     - পাবলিক কার্ড/টেবিলে দেখানো হবে: ছবি/অ্যাভাটার, নাম, বোর্ড রোল, টেকনোলজি, সেমিস্টার, শিফট, ব্যাচ ও সেকশন।
     - **Privacy Rule:** সাধারণ `student` কার্ডে ক্লিক করলে বায়োডাটা মডালে ব্যক্তিগত ফোন, ইমেইল, রেজিস্ট্রেশন নম্বর, রক্তের গ্রুপ ও ঠিকানা (`bio`) **লুকানো থাকবে** (কেবল নিজের প্রোফাইলে বা `admin`/`teacher` লগইনে দেখা যাবে)।

3. **Dedicated Teacher Directory Page (`teacher-directory`):**
   - **Technology & Shift Filters:** ৬টি BSPI টেকনোলজি ট্যাব + শিফট ফিল্টার (`১ম শিফট`, `২য় শিফট`, `উভয় শিফট / অতিথি শিক্ষক`) + নাম বা পদবি দিয়ে লাইভ সার্চ।
   - **Teacher Cards & Profile Modal:** কার্ডে থাকবে ছবি, নাম, পদবি (`Designation`), টেকনোলজি ও শিফট। কার্ডে ক্লিক করলে আধুনিক **Teacher Profile Modal** ওপেন হবে যেখানে শিক্ষকের অনুমোদিত অফিশিয়াল তথ্য, যোগ্যতা, পাঠদানের বিষয়সমূহ ও অফিশিয়াল যোগাযোগের তথ্য পরিচ্ছন্নভাবে দেখা যাবে।

### Visual Identity & Theme

- **Aesthetic Direction:** আধুনিক, হালকা ও পরিচ্ছন্ন প্রাতিষ্ঠানিক SaaS ড্যাশবোর্ড (`bsgpi` ক্যাম্পাস পোর্টাল স্টাইল), যেখানে কোনো ভিজ্যুয়াল জ্যাম বা অতিরিক্ত ব্যাজ-ক্লাটার থাকবে না।
- **Color Palette & Tokens:**
  - ব্যাকগ্রাউন্ড: `#F8FAFC` (`bg-slate-50`), সারফেস কার্ড: `#FFFFFF` (`bg-white`) সাথে `border-slate-200/80`।
  - প্রাইমারি অ্যাকসেন্ট: `#1D4ED8` (`blue-700`), অ্যাক্টিভ নেভ হাইলাইট: `bg-blue-50/95` + `text-blue-800` + সূক্ষ্ম `border-blue-200/70`।
  - নিউট্রাল টেক্সট: হেডিং `#0F172A` (`slate-900`), সেকেন্ডারি `#475569` (`slate-600`), মেটা `#64748B` (`slate-500`)।
- **Typography & Layout Discipline:**
  - বাংলা টেক্সটের জন্য `Noto Sans Bengali` ও ইংরেজি/সংখ্যার জন্য `Inter`/`Plus Jakarta Sans` এবং রোল/পরিসংখ্যানে `tabular-nums` ব্যবহার।
  - বাটন ও ফিল্টার কন্ট্রোল এক লাইনে রাখতে `whitespace-nowrap shrink-0` ব্যবহার; স্ট্যাটিক স্ট্যাটাস পিল (`rounded-full`) ও `border-l-4` বর্ডার সম্পূর্ণ বর্জন।
- **Interactive Feedback & Motion:**
  - এক্সপ্যান্ডেবল মেনু, ট্যাব ও ভিউ সুইচে মসৃণ `motion/react` ট্রানজিশন (`150ms–200ms`), ডেটা লোডিংয়ে স্ক্যালিটন/স্পিনার ও খালি অবস্থার (`Empty State`) স্পষ্ট বাংলা বার্তা।

---

## 3. Key Product Decisions & Trade-Offs

- **Decision 1: বিদ্যমান Firestore Collections পুনঃব্যবহার ও Private Subcollection যুক্ত করা**
  - *Chosen Approach:* নতুন কোনো টপ-লেভেল কালেকশন না বানিয়ে বিদ্যমান `campus_students`, `campus_faculty`, `profiles`, `notices`, ও `routines` কালেকশনই ব্যবহার করা হবে। শুধু `campus_students`-এ `batch` ও `section` ঐচ্ছিক ফিল্ড যোগ হবে এবং প্রাইভেসির জন্য `campus_students/{studentId}/private/info` সাব-কালেকশন থাকবে।
  - *Why:* বিদ্যমান সব ডেটা, অ্যাডমিন কন্ট্রোল, ওভারভিউ স্ট্যাটিসটিক্স ও AI কনটেক্সট অক্ষুণ্ণ থাকবে, আবার সার্ভার-সাইড (Firestore Rules) লেভেলে PII সুরক্ষাও নিশ্চিত হবে।
  - *Alternatives Considered:* (১) শুধু ফ্রন্টএন্ড UI-তে ফোন/ইমেইল লুকানো—এটি নেটওয়ার্ক ট্যাবে ডেটা ফাঁস করে; (২) সম্পূর্ণ নতুন কালেকশন বানানো—এতে অপ্রয়োজনীয় ডুপ্লিকেশন ও মাইগ্রেশন জটিলতা বাড়ে।

- **Decision 2: সমন্বিত `CampusDirectoryPanel`-কে দুটি Dedicated পেজে রূপান্তর**
  - *Chosen Approach:* এক পেজের ভেতরে সাব-ট্যাব রাখার বদলে আলাদা `StudentDirectoryPanel` এবং `TeacherDirectoryPanel` কম্পোনেন্ট তৈরি করে সাইডবারের এক্সপ্যান্ডেবল `Campus Directory` মেনু থেকে সরাসরি অ্যাক্সেসযোগ্য করা হবে (তবে ডিপার্টমেন্টভিত্তিক ডিরেক্টরি শেয়ার্ড হেল্পার ব্যবহার করবে)।
  - *Why:* শিক্ষার্থী ও শিক্ষকের ফিল্টারিং চাহিদা ভিন্ন (শিক্ষার্থীর জন্য Semester/Batch/Section/Roll Sort/Card-Table Toggle; শিক্ষকের জন্য Designation/Shift/Guest Teacher)। আলাদা পেজ হলে দুটি পেজই অনেক দ্রুত, ফোকাসড ও পরিচ্ছন্ন হয়।

- **Decision 3: রোল নম্বর সংখ্যাসূচক (`Numeric Ascending`) সর্টিং ও Batch/Section ডাটা সাপোর্ট**
  - *Chosen Approach:* রোল নম্বর স্ট্রিং হিসেবে স্টোর থাকলেও ডিরেক্টরিতে সর্টিংয়ের সময় সংখ্যাসূচক তুলনা (`localeCompare(..., { numeric: true })` বা `Number` পার্সিং) ব্যবহার হবে যাতে `650009`-এর পরে `650010` আসে। পাশাপাশি সাইনআপ, প্রোফাইল আপডেট, অ্যাডমিন ফর্ম ও CSV/Excel ইমপোর্টারে `batch` ও `section` ঐচ্ছিক ইনপুট হিসেবে যুক্ত হবে।
  - *Why:* পুরোনো রেকর্ড যাতে কোনো এরর ছাড়াই কাজ করে সেজন্য `batch` ও `section` optional রাখা হয়েছে, কিন্তু নতুন বা এডিট করা রেকর্ডে সহজেই সেট ও ফিল্টার করা যাবে।

---

## 4. Technical Architecture & Data Strategy

### Architecture & Component Diagram

```text
┌──────────────────────────────────────────────────────────────────────────────┐
│                       CampusOS Shell & Auth Guard (App)                      │
│  Firebase Auth Custom Claims (request.auth.token.role) + Verified Admin      │
└───────────────────┬──────────────────────────────────┬───────────────────────┘
                    │                                  │
        ┌───────────▼───────────┐          ┌───────────▼──────────────────┐
        │   Role-Aware Sidebar  │          │  Mobile Drawer & Bottom Bar  │
        │ 1. Administration     │          │  (5 quick role-based tabs)   │
        │    (admin/teacher)    │          └───────────┬──────────────────┘
        │ 2. Campus             │                      │
        │ 3. Campus Directory   ├──────────────────────┘
        │    ├─ Student Dir.    │
        │    └─ Teacher Dir.    │
        │ 4. Resources          │
        │ 5. Account            │
        └───────────┬───────────┘
                    │ ActiveTab Routing
      ┌─────────────┼──────────────────────┬──────────────────────────┐
      ▼             ▼                      ▼                          ▼
┌───────────┐ ┌──────────────────┐ ┌──────────────────┐ ┌─────────────────────┐
│ Admin /   │ │ StudentDirectory │ │ TeacherDirectory │ │ Overview / Notices  │
│ Teacher   │ │ Panel            │ │ Panel            │ │ Routines / BTEB /   │
│ Panels    │ │ - 6 BSPI Techs   │ │ - 6 BSPI Techs   │ │ Notes / AI / L&F    │
└─────┬─────┘ │ - Sem/Shift/     │ │ - Shift / Guest  │ └──────────┬──────────┘
      │       │   Batch/Section  │ │ - Search         │            │
      │       │ - Roll Asc Sort  │ └────────┬─────────┘            │
      │       │ - Card / Table   │          │                      │
      │       └────────┬─────────┘          │                      │
      │                │                    │                      │
      ▼                ▼                    ▼                      ▼
┌──────────────────────────────────────────────────────────────────────────────┐
│                 Role-Aware BioDataModal & ProfileBioModal                    │
│  - General Student: Public student info only; Teacher official profile       │
│  - Teacher / Admin / Self: Public info + Private PII subcollection read/edit │
└──────────────────────────────────────┬───────────────────────────────────────┘
                                       │
                                       ▼
┌──────────────────────────────────────────────────────────────────────────────┐
│                      Cloud Firestore & Security Rules                        │
│  - profiles/{uid}                 (Own + Admin RBAC)                         │
│  - campus_students/{id}           (Public directory + batch/section)         │
│      └─ private/info              (PII: Admin, Teacher, Owner ONLY)          │
│  - campus_faculty/{id}            (Official directory & shift/designation)   │
│  - notices / routines             (Staff/Admin write, Signed-in read)        │
└──────────────────────────────────────────────────────────────────────────────┘
```

### Data Model & `firestore.rules` Changes

- **Schema Additions (`CampusStudent`):**
  - বিদ্যমান ফিল্ডের সাথে ঐচ্ছিক `batch` (`string`, সর্বোচ্চ ৩০ অক্ষর, যেমন `2022-23` / `Batch-22`) এবং `section` (`string`, সর্বোচ্চ ২০ অক্ষর, যেমন `A`, `B`, `C`) ফিল্ড যুক্ত হবে।
- **PII Isolation Subcollection:**
  - `campus_students/{studentId}/private/info` ডকুমেন্টে সংবেদনশীল তথ্য (`phone`, `contact_email`, `registration_number`, `blood_group`, `bio`) সংরক্ষিত হবে।
  - `firestore.rules`-এ এই সাব-কালেকশনের জন্য строго রুল থাকবে:
    `allow get, list: if isSignedIn() && isValidId(studentId) && (isAdmin() || isTeacher() || isOwner(studentId));`
    `allow create, update: if isSignedIn() && isValidId(studentId) && isValidStudentPrivateInfo(incoming()) && (isAdmin() || isOwner(studentId));`
  - **নিরাপত্তা নীতি (Plain-Language Security Checks):**
    1. পাবলিক সাইন-আপ সবসময় শুধু `student` রোলে সীমাবদ্ধ থাকবে; কেউ নিজে রোল বাড়িয়ে `teacher` বা `admin` হতে পারবে না।
    2. অ্যাডমিন ও শিক্ষকের অনুমতি যাচাই হবে সার্ভার-সই করা Firebase Custom Claims (`request.auth.token.role`) এবং ভেরিফায়েড বুটস্ট্র্যাপড অ্যাডমিন ইমেইল (`sazzadhossainhridoy961@gmail.com`) দিয়ে।
    3. সাধারণ শিক্ষার্থীরা ব্রাউজার DevTools বা সরাসরি Firestore কুয়েরি চালিয়েও অন্য শিক্ষার্থীর ফোন নম্বর, ইমেইল বা রেজিস্ট্রেশন নম্বর পড়তে পারবে না।
- **Firestore Blueprint & Deploy:**
  - `firebase-blueprint.json`-এ `batch`, `section` ও প্রাইভেট সাব-কালেকশন স্কিমা আপডেট করা হবে এবং নিয়ম অনুযায়ী `firestore.rules` পরিবর্তন করে ESLint ও `DeployRules` দিয়ে ডিপ্লয় করা হবে।

### Module & Component Change Summary

| অংশ / মডিউল | ধরন | মূল পরিবর্তন ও দায়িত্ব |
| :--- | :--- | :--- |
| **Sidebar & App Navigation** (`App`, `types`) | আপডেট | `ActiveTab`-এ `'student-directory'` ও `'teacher-directory'` যোগ করা; `getRoleNavItems` ও ডেস্কটপ/মোবাইল সাইডবারে ৫-সেকশন গ্রুপ, এক্সপ্যান্ডেবল `Campus Directory` মেনু, `Account` সেকশন (`আমার প্রোফাইল`, `আমার বায়োডাটা`, `লগ আউট`) এবং রোল-ভিত্তিক মোবাইল বটম ট্যাব ইমপ্লিমেন্ট করা। |
| **Dedicated Student Directory** (`StudentDirectoryPanel`) | **নতুন কম্পোনেন্ট** | ৬টি BSPI টেকনোলজি ট্যাব/ফিল্টার, Semester, Shift, Batch, Section ফিল্টার, নাম/রোল লাইভ সার্চ, সংখ্যাসূচক রোল সর্টিং, Card/Table ভিউ টগল এবং প্রাইভেসি-সেফ কার্ড/টেবিল ডিসপ্লে। |
| **Dedicated Teacher Directory** (`TeacherDirectoryPanel`) | **নতুন কম্পোনেন্ট** | ৬টি BSPI টেকনোলজি ট্যাব/ফিল্টার, Shift (`1st`, `2nd`, `Both Shifts`) ফিল্টার, নাম/পদবি সার্চ, গেস্ট টিচার চিহ্নিতকরণ ও টিচার কার্ড ক্লিক করে প্রোফাইল মডাল ওপেন করা। |
| **Role-Aware BioData & Profile Modals** (`BioDataModal`, `ProfileBioModal`) | আপডেট | ভিউয়ারের রোল (`viewerRole`, `viewerUid`) অনুযায়ী স্টুডেন্ট বায়োডাটায় PII গেটিং + `private/info` সাব-কালেকশন রিড/রাইট, এবং `batch` ও `section` প্রদর্শন/এডিট যুক্ত করা। |
| **Admin, Teacher, Overview & Importer** (`AdminPanel`, `TeacherPanel`, `OverviewPanel`, `AuthScreen`, `bspiImport`) | আপডেট | স্টুডেন্ট ফর্ম ও CSV/Excel ইমপোর্টারে `batch` ও `section` সাপোর্ট, প্রাইভেট PII সেভিং/লোডিং সিঙ্ক, এবং ওভারভিউ/প্যানেল লিঙ্কগুলোকে নতুন ডিরেক্টরি পেজে যুক্ত করা। |
| **Database Schema & Rules** (`firestore.rules`, `firebase-blueprint.json`) | আপডেট | `campus_students`-এ `batch`/`section` allowlist, `campus_students/{studentId}/private/info` প্রাইভেট সাব-কালেকশন রুল এবং স্কিমা আপডেট। |

### Interactive Component & State Mapping

- **Sidebar Accordion & Route Switching:** `campusDirectoryOpen` স্টেট দিয়ে এক্সপ্যান্ড/কলাপ্স হবে; যদি `activeTab` হয় `'student-directory'` বা `'teacher-directory'`, তবে গ্রুপ স্বয়ংক্রিয়ভাবে খোলা ও হাইলাইট থাকবে। মোবাইল ড্রয়ারে যেকোনো আইটেমে ক্লিক করলে ট্যাব পরিবর্তনের সাথে সাথে ড্রয়ার বন্ধ হবে।
- **Student Directory Filtering & Sorting:** সব ফিল্টার (`deptFilter`, `semFilter`, `shiftFilter`, `batchFilter`, `sectionFilter`, `searchQuery`, `viewMode`) `useMemo` দিয়ে client-side-এ ফিল্টার করে রোল নম্বর অনুযায়ী ascending সর্ট করবে; একই সাথে একটি `ফিল্টার রিসেট` বাটন থাকবে।
- **PII Lazy Load in BioDataModal:** `admin`, `teacher`, অথবা নিজ প্রোফাইলের মালিক যখন কোনো স্টুডেন্ট কার্ডে ক্লিক করবে, `BioDataModal` সরাসরি `campus_students/{studentId}/private/info` থেকে ব্যক্তিগত ফিল্ড পড়ে দেখাবে (সাধারণ শিক্ষার্থীর ক্ষেত্রে রিড কলই করা হবে না এবং UI-তে নিরাপদ প্রাইভেসি নির্দেশক দেখাবে)।

### Step-by-Step Implementation Phases

1. **Phase 1 — Schema, Types, Importer & Security Rules:**
   `types.ts`, `firebase-blueprint.json`, `bspiImport.ts` এবং `firestore.rules`-এ `batch`, `section` ও `private/info` সাব-কালেকশন যুক্ত করে নিয়ম ভ্যালিডেশন ও Rules Deployment সম্পন্ন করা।
2. **Phase 2 — Role-Aware Sidebar & Navigation Refactor:**
   `App.tsx`-এ ৫টি সেকশনে বিভক্ত ডেস্কটপ সাইডবার, এক্সপ্যান্ডেবল `Campus Directory` সাব-মেনু, `Account` অ্যাকশন, মোবাইল ড্রয়ার এবং বটম নেভিগেশন আপডেট করা।
3. **Phase 3 — Dedicated Directory Pages:**
   নতুন `StudentDirectoryPanel.tsx` ও `TeacherDirectoryPanel.tsx` তৈরি করে ৬টি BSPI টেকনোলজি, মাল্টি-ফিল্টার, রোল সর্টিং, Card/Table ভিউ এবং টিচার মডাল ইন্টিগ্রেট করা (এবং `OverviewPanel`/`TeacherPanel`-এর ডিরেক্টরি লিঙ্ক আপডেট করা)।
4. **Phase 4 — Privacy-Gated Modals, Forms & Verification:**
   `BioDataModal.tsx`, `ProfileBioModal.tsx`, `AdminPanel.tsx`, এবং `AuthScreen.tsx`-এ রোল-ভিত্তিক PII প্রদর্শন ও `batch`/`section` ইনপুট সিঙ্ক করা; এরপর টেস্ট, `compile_applet`, `lint_applet` ও লাইভ ব্রাউজার ভেরিফিকেশন চালানো।
