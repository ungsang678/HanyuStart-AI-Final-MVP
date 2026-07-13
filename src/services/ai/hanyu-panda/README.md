# Hanyu Panda Engine

Bộ code này là rule-based / knowledge-based tutor engine cho HanyuStart AI.

## Cách dùng nhanh

```js
import { askHanyuPanda } from '@/services/ai/hanyu-panda/panda-router-service'

const answer = await askHanyuPanda({
  message: 'Giải thích từ 你好',
  userId: currentUser?.uid,
  context: {
    progressRows: [],
    quizAttempts: [],
    lessons: [],
  },
})
```

## Ghi chú production

- Không gọi Gemini/Firebase AI Logic mặc định.
- Không lưu full chat history.
- Knowledge gap và usage đang no-op remote để tránh phát sinh Firestore cost khi rules chưa sẵn sàng.
- `meaningEn` chỉ dùng để trace nguồn, UI nên ưu tiên `meaningVi`.
- Có thể mở rộng dataset bằng Colab strict pipeline và thay các file trong `data/generated`.
