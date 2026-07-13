<script setup>
defineProps({
  searchLabel: {
    type: String,
    default: 'Search',
  },
  searchPlaceholder: {
    type: String,
    default: 'Search...',
  },
  searchValue: {
    type: String,
    default: '',
  },
  filters: {
    type: Array,
    default: () => [],
  },
})

const emit = defineEmits(['update:searchValue', 'filter'])
</script>

<template>
  <div class="admin-toolbar">
    <label class="admin-toolbar__search">
      <span>{{ searchLabel }}</span>
      <input
        :value="searchValue"
        :placeholder="searchPlaceholder"
        @input="emit('update:searchValue', $event.target.value)"
      />
    </label>

    <div v-if="filters.length" class="admin-toolbar__filters">
      <button
        v-for="filter in filters"
        :key="filter.value"
        type="button"
        :class="{ 'admin-toolbar__filter--active': filter.active }"
        @click="emit('filter', filter.value)"
      >
        {{ filter.label }}
      </button>
    </div>

    <slot />
  </div>
</template>
