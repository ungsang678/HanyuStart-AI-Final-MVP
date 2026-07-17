# HanyuStart AI

HanyuStart AI là nền tảng học tiếng Trung dùng Vue frontend, Firebase Authentication, Cloud Firestore, Realtime Database, Firebase Hosting, Firebase App Check và Cloudflare Worker cho Hanyu Panda/AI. AI secret không nằm trong frontend; mọi secret vận hành phải nằm ở môi trường local, Firebase hoặc Wrangler/Cloudflare.

## 1. Tính năng chính

- Authentication bằng Firebase Email/Password.
- Hồ sơ người học, trạng thái tài khoản và thông tin học tập.
- Chủ đề, bài học, từ vựng, mẫu câu và hội thoại.
- Practice, Quiz, Progress và dashboard học tập.
- Notification realtime.
- Admin CMS cho user, topic, lesson, image và nội dung học.
- Hanyu Panda cho tra cứu/tư vấn học tập.
- AI Vocabulary Drafts cho luồng review/publish từ vựng AI.
- Runtime Image Library trên Realtime Database.
- Email verification tùy chọn và password reset.

## 2. Kiến trúc công nghệ

- Vue `^3.5.39`
- Vite `^8.1.1`
- Pinia `^3.0.4`
- Vue Router `^5.1.0`
- Firebase JS SDK `^12.15.0`
- Firebase Authentication
- Cloud Firestore
- Realtime Database
- Firebase Hosting
- Firebase App Check
- Cloudflare Workers với Wrangler `^4.0.0`
- Package manager: npm với `package-lock.json`
- Node.js: xem `.nvmrc` (`22.12.0`)

## 3. Cấu trúc thư mục

```text
src/
  app/
  components/
  layouts/
  services/
  stores/
  views/
  styles/
workers/
scripts/
tests/
public/
shared/
docs/
```

`src/` chứa frontend Vue. `workers/` chứa Cloudflare Worker của Hanyu Panda. `scripts/` chứa seed, migration, check và regression scripts. `tests/` chứa Rules tests. `public/` chứa asset tĩnh. `shared/` chứa logic dùng chung giữa frontend, tests và Worker.

## 4. Yêu cầu môi trường

- Node.js `22.12.0` hoặc version tương thích với `.nvmrc`.
- npm đi kèm Node.js.
- Firebase CLI để chạy emulator, deploy Hosting/Rules và kiểm tra project.
- Wrangler CLI để chạy hoặc deploy Cloudflare Worker.
- Quyền truy cập Firebase project khi chạy môi trường thật.
- Quyền truy cập Cloudflare account khi chạy hoặc deploy Worker.

## 5. Cài đặt local

```powershell
git clone <repository-url>
cd hanyustart-ai-clean
npm install
```

Không dùng đường dẫn máy cá nhân trong cấu hình repository.

## 6. Cấu hình môi trường frontend

Tạo file local từ template:

```powershell
Copy-Item .env.example .env.local
```

Các biến quan trọng:

- `VITE_FIREBASE_API_KEY`, `VITE_FIREBASE_AUTH_DOMAIN`, `VITE_FIREBASE_PROJECT_ID`, `VITE_FIREBASE_MESSAGING_SENDER_ID`, `VITE_FIREBASE_APP_ID`: bắt buộc cho Firebase Web SDK.
- `VITE_FIREBASE_STORAGE_BUCKET`, `VITE_FIREBASE_MEASUREMENT_ID`: tùy chọn theo Firebase app.
- `VITE_FIREBASE_DATABASE_URL`: cần khi dùng Realtime Database.
- `VITE_FIREBASE_APPCHECK_ENABLED`: bật App Check, thường `false` khi local và `true` khi production đã cấu hình.
- `VITE_FIREBASE_APPCHECK_SITE_KEY`: reCAPTCHA Enterprise site key cho App Check.
- `VITE_FIREBASE_APPCHECK_DEBUG_TOKEN`: local debug token, không commit.
- `VITE_HANYU_PANDA_AI_PROXY_URL`: origin của Cloudflare Worker, ví dụ `http://127.0.0.1:8787` khi local.
- `VITE_HANYU_PANDA_REMOTE_USAGE_LOGGING`: bật/tắt remote usage logging cho Hanyu Panda.
- `VITE_MONITORING_ENVIRONMENT`: nhãn môi trường cho màn hình admin monitoring.

Không đặt service account, Worker secret, token hoặc password vào biến `VITE_*`.

## 7. Chạy frontend local

```powershell
npm run dev -- --host 127.0.0.1 --port 5175
```

URL local:

```text
http://127.0.0.1:5175
```

## 8. Chạy Cloudflare Worker local

Worker hiện nằm ở `workers/hanyu-panda-ai-proxy`.

```powershell
cd workers/hanyu-panda-ai-proxy
npm install
npx wrangler dev --env development --port 8787
```

Nếu về sau Worker cần secret, cấu hình bằng Wrangler, không đưa vào Git:

```powershell
npx wrangler secret put <SECRET_NAME>
```

Worker hiện dùng Cloudflare AI binding và Firebase project metadata trong `wrangler.toml`; token Cloudflare, Firebase ID token hoặc credential không được lưu trong source.

## 9. Firebase Emulator hoặc local services

`firebase.json` khai báo emulator cho Authentication, Cloud Firestore và Realtime Database.

```powershell
firebase emulators:start --only auth,firestore,database
```

Rules tests trong `package.json` sẽ tự gọi emulator khi script tương ứng hỗ trợ:

```powershell
npm run test:rtdb-rules
npm run test:panda-telemetry
npm run test:firestore-notification-rules
```

## 10. Test và kiểm tra source

Các lệnh chính có thật trong `package.json`:

```powershell
npm run check:final
npm run build
npm run check:worker
npm run test:auth-admin-users
npm run test:notification-realtime
npm run test:admin-lesson-editor-ui
npm run test:task4:worker
npm run test:task4:frontend
npm run test:task4:admin
npm run test:panda-telemetry
npm run test:rtdb-rules
npm run test:firestore-notification-rules
```

Khuyến nghị trước commit: chạy `npm run check:final`, `npm run build`, `npm run check:worker` và các test liên quan tới phần vừa sửa.

## 11. Build production

```powershell
npm run build
```

Output production nằm trong `dist/`. Folder này là build artifact và không được commit.

## 12. Deploy Firebase Hosting

Deploy Hosting:

```powershell
firebase deploy --only hosting --project hanyustart-ai
```

Nếu có thay đổi Firestore Rules hoặc indexes:

```powershell
firebase deploy --only firestore:rules,firestore:indexes --project hanyustart-ai
```

Nếu có thay đổi Realtime Database Rules:

```powershell
firebase deploy --only database --project hanyustart-ai
```

Không dùng `firebase deploy` toàn bộ như lệnh mặc định nếu chưa review phạm vi deploy.

## 13. Deploy Cloudflare Worker

Worker có cấu hình production trong `workers/hanyu-panda-ai-proxy/wrangler.toml`.

```powershell
cd workers/hanyu-panda-ai-proxy
npx wrangler deploy
```

Trước deploy cần kiểm tra `ALLOWED_ORIGINS`, Firebase project, rate-limit bindings và `npm run check:worker`. Secret phải cấu hình bằng Wrangler hoặc Cloudflare dashboard, không commit.

## 14. Cấu hình Firebase Authentication

Trong Firebase Console:

- Bật provider Email/Password.
- Authorized domains gồm `localhost`, `127.0.0.1` và production domain.
- Cấu hình template Email address verification.
- Cấu hình template Password reset.
- Custom action handler trỏ tới `/auth/action`.

Email verification là tùy chọn trong product flow hiện tại và không chặn learner đăng nhập/học nếu policy chưa đổi.

## 15. Firebase Security

- Firebase Web config trong frontend không phải Admin SDK secret.
- Service account tuyệt đối không commit.
- Worker secret lưu qua Wrangler/Cloudflare, không lưu trong Git.
- App Check dùng để giảm abuse, không thay thế Security Rules.
- Firestore Rules, Firestore indexes và Realtime Database Rules phải được test và deploy riêng khi thay đổi.
- Client không được tự đặt role, status hoặc privileged field; server/Rules phải xác minh identity, role và ownership.

## 16. Tài khoản và dữ liệu seed

Tạo file seed local:

```powershell
Copy-Item .env.seed.example .env.seed.local
```

Seed scripts hiện có:

```powershell
npm run seed:beginner-learning:dry-run
npm run seed:beginner-learning:write
npm run seed:accounts
npm run seed:learning
```

Chỉ chạy seed trên local/dev hoặc project đã được xác nhận. Không đưa tài khoản thật, password thật hoặc dữ liệu production vào README hoặc Git.

## 17. Quy trình dành cho developer mới

1. Clone repository.
2. Cài dependencies bằng `npm install`.
3. Tạo `.env.local` từ `.env.example`.
4. Cấu hình Firebase project và Authorized domains.
5. Chạy Worker local nếu dùng Hanyu Panda remote path.
6. Chạy frontend local.
7. Chạy test liên quan.
8. Chạy production build.

## 18. Các file không nằm trong repository

Developer hoặc operator phải tự cung cấp:

- `.env.local`
- `.env.development` và `.env.production` nếu cần chạy env verification theo mode.
- Production environment variables.
- Service account nếu chạy script privileged.
- Wrangler secrets hoặc Cloudflare dashboard secrets.
- Firebase access.
- Cloudflare access.

## 19. Quy trình trước khi tạo Pull Request

- Chạy `npm run check:final`.
- Chạy `npm run build`.
- Chạy các test liên quan tới phần thay đổi.
- Kiểm tra `git diff`.
- Kiểm tra không có secret trong staged diff.
- Không commit `dist/`, log, backup, ZIP, audit folder, `.env.*` thật hoặc service account.

## 20. Trạng thái bàn giao

- Source cleanup và README production handoff được thực hiện trong commit bàn giao này.
- `npm run check:final`: PASS trong lần bàn giao ngày 2026-07-17.
- `npm run build`: PASS trong lần bàn giao ngày 2026-07-17.
- Test trọng yếu đã PASS trong lần bàn giao: Auth/Admin Users, Notification realtime, Admin Lesson Editor UI, Admin Task 4, Frontend Task 4, Worker Task 4, AI Worker contract, Firestore Rules cho Hanyu Panda/Notification và RTDB Rules.
- Production deployment phải được xác nhận riêng sau khi operator chạy deploy.
- Email E2E với Gmail thật chưa được xác nhận trong repository cleanup này.
- Worker production smoke chưa được xác nhận nếu chưa deploy/smoke riêng.
