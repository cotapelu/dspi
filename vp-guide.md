# Vite+ (vp) Full System Guide

Hướng dẫn thiết lập hệ thống Vite+ toàn diện từ A-Z: cấu trúc thư mục, file cấu hình, git hooks, CI/CD, IDE, quy trình commit/push và quy tắc layering.

---

## 1. Cấu trúc thư mục chuẩn

```
project-root/
├── .github/
│   └── workflows/
│       └── ci.yml
├── .husky/
│   ├── pre-commit
│   └── pre-push
├── .vscode/
│   └── settings.json
├── src/
│   └── ...
├── test/
│   └── *.test.ts
├── .gitignore
├── package.json
├── vite.config.ts
├── tsconfig.json
└── eslint.config.mjs (tùy chọn, nếu dùng ESLint layering)
```

---

## 2. package.json — Scripts chuẩn

```json
{
  "name": "ten-du-an",
  "version": "1.0.0",
  "private": true,
  "type": "module",
  "scripts": {
    "dev": "vp dev",
    "preview": "vp preview",
    "build": "vp build",
    "check": "vp check",
    "check:fix": "vp check --fix",
    "test": "vp test",
    "test:run": "vp test --run",
    "test:ui": "vp test --ui",
    "test:cov": "vp test --coverage",
    "lint": "vp lint",
    "lint:fix": "vp lint --fix",
    "fmt": "vp fmt",
    "staged": "vp staged",
    "ci": "vp check && vp test --run && vp build",
    "prepare": "husky"
  },
  "devDependencies": {
    "husky": "^9.1.7",
    "typescript": "^5.x",
    "vite-plus": "^1.6.0"
  },
  "engines": {
    "node": ">=24.9.0"
  }
}
```

### Ý nghĩa từng script

| Script        | Chức năng                                         |
| ------------- | ------------------------------------------------- |
| `dev`         | Chạy dev server                                   |
| `preview`     | Xem bản build trước khi deploy                    |
| `build`       | Đóng gói sản phẩm                                 |
| `check`       | Kiểm tra định dạng, lint và type                  |
| `check:fix`   | Tự động sửa lỗi format, lint, type                |
| `test`        | Chạy test (watch mode)                            |
| `test:run`    | Chạy test một lần, thoát                          |
| `test:ui`     | Chạy test có giao diện                            |
| `test:cov`    | Chạy test với coverage                            |
| `lint`        | Chạy lint (Oxlint)                                |
| `lint:fix`    | Tự động sửa lỗi lint                              |
| `fmt`         | Format toàn bộ code (Oxfmt)                       |
| `staged`      | Kiểm tra file staged trước commit                 |
| `ci`          | Chuỗi full: check → test → build                  |
| `prepare`     | Khởi tạo Husky sau `npm install`                  |
| `lint`      | Chạy lint                                         |
| `lint:fix`  | Tự sửa lỗi lint                                   |
| `fmt`       | Format toàn bộ code                               |
| `staged`    | Kiểm tra các file staged trước commit             |
| `ci`        | Chuỗi full: check → test → build (dùng cho CI/CD) |
| `prepare`   | Khởi tạo Husky sau khi `npm install`              |

---

## 3. vite.config.ts — Trái tim dự án

```ts
import { defineConfig } from 'vite-plus';

export default defineConfig({
  // 1. Vite (Dev & Build)
  server: {
    port: 3000,
    open: true,
  },
  build: {
    outDir: 'dist',
    sourcemap: true,
  },

  // 2. Vitest (Unit & Component Test)
  test: {
    include: ['src/**/*.{test,spec}.{ts,tsx}'],
    testTimeout: 120_000,
    coverage: {
      provider: 'v8',
      reporter: ['text', 'html'],
    },
  },

  // 3. Oxfmt (Thay thế Prettier)
  fmt: {
    singleQuote: true,
    semi: true,
    tabWidth: 2,
    trailingComma: 'all',
    printWidth: 100,
  },

  // 4. Oxlint (Thay thế ESLint)
  lint: {
    ignorePatterns: ['dist/**', 'node_modules/**', 'coverage/**'],
    options: { typeAware: true, typeCheck: true },
  },

  // 5. Git Staged (Thay thế lint-staged)
  staged: {
    '*.{ts,tsx,js,jsx}': 'vp check --fix',
    '*.{json,md,css}': 'vp fmt',
  },
});
```

---

## 4. tsconfig.json

```json
{
  "compilerOptions": {
    "target": "ES2022",
    "module": "ESNext",
    "moduleResolution": "bundler",
    "strict": true,
    "esModuleInterop": true,
    "skipLibCheck": true,
    "noEmit": true,
    "types": ["vitest/globals"]
  },
  "include": ["src"]
}
```

> Nếu là dự án Node.js CLI, hãy đổi `module` và `moduleResolution` thành `NodeNext`, và thêm `scripts`, `test` vào `include`.

---

## 5. Git Hooks — Husky

### `.husky/pre-commit` (Chặn commit nếu code chưa sạch)

```sh
npm run fmt
npm run check
npm run test:run
npm run build
```

**Thứ tự thực thi:**

1. `fmt` — Format code
2. `check` — Kiểm tra type + lint
3. `test:run` — Chạy toàn bộ test
4. `build` — Đóng gói build

Nếu bất kỳ bước nào thất bại → **commit bị chặn**.

### `.husky/pre-push` (Tùy chọn)

```sh
npm test && npm run build
```

> Nếu đã có GitHub Actions CI chạy trên mỗi push, có thể bỏ file này để tránh làm chậm push lokal.

### Khởi tạo Husky

```sh
npm install --save-dev husky
npx husky init
```

Hoặc thêm vào `package.json`:

```json
"scripts": {
  "prepare": "husky"
}
```

---

## 6. GitHub Actions — CI/CD

### `.github/workflows/ci.yml`

```yaml
name: CI Pipeline

on:
  push:
    branches: [main]
  pull_request:
    branches: [main]

jobs:
  verify:
    runs-on: ubuntu-latest
    steps:
      - name: Checkout code
        uses: actions/checkout@v4

      - name: Setup Node.js
        uses: actions/setup-node@v4
        with:
          node-version: 24
          cache: 'npm'

      - name: Install dependencies
        run: npm ci

      - name: Check, Test & Build
        run: npm run ci
```

Pipeline sẽ tự động chạy `vp check && vp test --run && vp build` trên mỗi push hoặc pull request vào nhánh `main`.

---

## 7. VS Code — Cấu hình IDE chia sẻ

### `.vscode/settings.json`

```json
{
  "editor.formatOnSave": true,
  "editor.defaultFormatter": "oxc.oxc-vscode",
  "editor.codeActionsOnSave": {
    "source.fixAll.oxc": "explicit"
  }
}
```

> Cài đặt extension **Oxc** trên VS Code để editor nhận diện trực tiếp cấu hình lint và fmt từ `vite.config.ts`.

---

## 8. .gitignore

```
node_modules
dist
coverage
.env
.env.local
*.log
.DS_Store
.vite/
```

---

## 9. ESLint Layering (Tùy chọn)

Nếu dự án có quy tắc phân lớp (ví dụ: `runtime/` không được import từ `interactive-mode/`), tạo `eslint.config.mjs`:

```js
import tseslint from 'typescript-eslint';

export default tseslint.config(
  {
    ignores: ['dist/**', 'node_modules/**'],
  },
  ...tseslint.config(
    {
      files: ['src/**/*.ts'],
      rules: {
        '@typescript-eslint/no-explicit-any': 'error',
        '@typescript-eslint/no-unused-vars': 'error',
        'no-console': ['warn', { allow: ['warn', 'error'] }],
      },
    },
    {
      files: ['src/runtime/**/*.ts'],
      rules: {
        'no-restricted-imports': [
          'error',
          {
            patterns: [
              {
                group: ['../interactive-mode/**'],
                message: 'runtime/ must not import from interactive-mode/',
              },
            ],
          },
        ],
      },
    },
  ),
);
```

---

## 10. Quy trình vận hành hằng ngày

### Bước 1: Cài đặt lần đầu

```sh
npm install
# Hoặc: vp i
# Husky sẽ tự kích hoạt sau khi cài xong (qua script prepare)
```

### Bước 2: Lúc ngồi code

```sh
npm run dev
# Hoặc: vp dev
```

### Bước 3: Lúc viết test

```sh
npm test
# Hoặc: vp test (tự chạy lại khi lưu file)
```

### Bước 4: Trước khi commit

```sh
npm run check:fix  # Tự sửa toàn bộ lỗi format, lint và type
git add .
git commit -m "feat: description"
# Husky sẽ tự chạy: fmt → check → test → build
```

Nếu toàn bộ 4 bước đều pass → commit thành công. Nếu có bất kỳ bước nào lỗi → commit bị chặn.

### Bước 5: Đẩy code lên Git

```sh
git push
# GitHub Actions sẽ tự chạy npm run ci (check → test → build)
```

### Bước 6: Đóng gói bản chính thức

```sh
npm run build
# Hoặc: vp build
```

---

## 11. Bảng tóm tắt các công cụ

| Mục đích           | Công cụ        | File cấu hình                          |
| ------------------ | -------------- | -------------------------------------- |
| Dev server & Build | Vite+          | `vite.config.ts`                       |
| Unit Test          | Vitest         | `vite.config.ts` (block `test`)        |
| Format             | Oxfmt          | `vite.config.ts` (block `fmt`)         |
| Lint               | Oxlint         | `vite.config.ts` (block `lint`)        |
| Git Staged         | vp staged      | `vite.config.ts` (block `staged`)      |
| Git Hooks          | Husky          | `.husky/pre-commit`, `.husky/pre-push` |
| CI/CD              | GitHub Actions | `.github/workflows/ci.yml`             |
| IDE                | VS Code + Oxc  | `.vscode/settings.json`                |
| Type Check         | TypeScript     | `tsconfig.json`                        |

---

## 12. Lệnh thường dùng

```sh
# Khởi tạo
npm install

# Chạy dev
npm run dev

# Chạy test (watch)
npm test

# Chạy test một lần
npm run test:run

# Format code
npm run fmt

# Kiểm tra toàn bộ
npm run check

# Tự sửa lỗi
npm run check:fix

# Build sản phẩm
npm run build

# Chuỗi CI đầy đủ
npm run ci
```

---

Kết thúc hướng dẫn.
