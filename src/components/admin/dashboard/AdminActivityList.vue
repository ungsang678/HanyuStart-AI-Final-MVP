<script setup>
defineProps({
  title: {
    type: String,
    default: 'Hoạt động gần đây',
  },
  items: {
    type: Array,
    default: () => [],
  },
  emptyMessage: {
    type: String,
    default: 'Chưa có hoạt động gần đây.',
  },
})
</script>

<template>
  <section class="admin-dashboard-panel admin-activity-panel">
    <div class="admin-dashboard-panel__head">
      <h2>{{ title }}</h2>
    </div>

    <div v-if="items.length" class="admin-activity-list">
      <article
        v-for="activity in items"
        :key="activity.id || activity.title"
        class="admin-activity-item"
      >
        <div>
          <strong>{{ activity.title }}</strong>
          <p v-if="activity.description">{{ activity.description }}</p>
        </div>

        <span>{{ activity.meta }}</span>
      </article>
    </div>

    <p v-else class="admin-dashboard-empty-hint">{{ emptyMessage }}</p>
  </section>
</template>