<script setup>
defineProps({
  items: {
    type: Array,
    default: () => [],
  },
  health: {
    type: Object,
    required: true,
  },
})
</script>

<template>
  <section
    class="admin-monitoring-alerts"
    :class="{ 'admin-monitoring-alerts--clear': !items.length }"
    aria-labelledby="monitoring-alerts-title"
  >
    <header>
      <div>
        <p class="admin-monitoring-section-eyebrow">Ưu tiên xử lý</p>
        <h2 id="monitoring-alerts-title">Cần chú ý</h2>
      </div>
      <span
        class="admin-monitoring-alerts__summary"
        :class="`admin-monitoring-alerts__summary--${health.tone}`"
      >
        {{ health.label }}
      </span>
    </header>

    <div v-if="items.length" class="admin-monitoring-alerts__grid">
      <article
        v-for="item in items"
        :key="item.key"
        class="admin-monitoring-alert"
        :class="`admin-monitoring-alert--${item.tone}`"
      >
        <strong>{{ item.count }}</strong>
        <div>
          <h3>{{ item.label }}</h3>
          <p>{{ item.detail }}</p>
        </div>
      </article>
    </div>

    <div v-else class="admin-monitoring-alerts__empty">
      <span aria-hidden="true">✓</span>
      <div>
        <strong>Không có cảnh báo vận hành</strong>
        <p>Timeout, rate limit, hard reject và lỗi lưu draft đều bằng 0.</p>
      </div>
    </div>
  </section>
</template>
