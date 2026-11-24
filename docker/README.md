# Deploy + CI

Người phụ trách: _(điền tên)_

## Việc phải làm cho M2

1. Deploy Vercel + nhập biến môi trường (DATABASE_URL, BETTER_AUTH_SECRET, BETTER_AUTH_URL).
2. CI ở root repo: file `.github/workflows/ci.yml` phải nằm ở root của repo, KHÔNG nằm trong thư mục con (để trong `frontend/` hay `my-app/` thì GitHub Actions không đọc).
3. Dockerfile / docker-compose để dành cho M3 (không bắt buộc cho M2).
4. Viết README + AI_LOG.md (mỗi người tự ghi phần của mình, đồ án nhóm là Mức AI 4).
5. Kiểm tra cuối trước khi nộp: link production mở được, tài khoản demo đăng nhập được, 2 CRUD chạy được trên production.

## Lưu ý

- Nhánh main là nhánh demo: chỉ merge từ dev khi đã check kỹ, tuyệt đối không push thẳng lên main.
- Deploy lần đầu hay lỗi build, đừng để deploy thử tới ngày nộp 26/11 — deploy thử ngày 25/11.
