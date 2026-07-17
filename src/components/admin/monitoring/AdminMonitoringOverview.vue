<script setup>
defineProps({
  health: {
    type: Object,
    required: true,
  },
  cards: {
    type: Array,
    default: () => [],
  },
  secondaryMetrics: {
    type: Array,
    default: () => [],
  },
})
</script>

<template>
  <section class="admin-monitoring-overview" aria-labelledby="monitoring-overview-title">
    <header class="admin-monitoring-overview__header">
      <div>
        <p class="admin-monitoring-section-eyebrow">Tổng quan vận hành</p>
        <h2 id="monitoring-overview-title">Trạng thái hệ thống</h2>
      </div>

      <div
        class="admin-monitoring-health"
        :class="`admin-monitoring-health--${health.tone}`"
      >
        <span aria-hidden="true" />
        <div>
          <strong>{{ health.label }}</strong>
          <small>{{ health.detail }}</small>
        </div>
      </div>
    </header>

    <div class="admin-monitoring-overview__cards">
      <article
        v-for="card in cards"
        :key="card.key"
        class="admin-monitoring-kpi"
        :class="`admin-monitoring-kpi--${card.tone}`"
      >
        <div class="admin-monitoring-kpi__topline">
          <span>{{ card.label }}</span>
          <component
            :is="card.icon"
            v-if="card.icon"
            :size="20"
            stroke-width="2"
            aria-hidden="true"
          />
        </div>
        <strong>{{ card.value }}</strong>
        <small>{{ card.detail }}</small>
      </article>
    </div>

    <dl class="admin-monitoring-overview__secondary">
      <div v-for="metric in secondaryMetrics" :key="metric.key">
        <dt>{{ metric.label }}</dt>
        <dd>{{ metric.value }}</dd>
      </div>
    </dl>
  </section>
</template>
