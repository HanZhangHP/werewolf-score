// 自定义下拉选择：替代原生 picker 的滚轮弹窗
// properties: name（多选框互斥用）, options（字符串数组）, value（选中下标，-1 未选）, placeholder
// events: change {value: 下标}, open {name}
Component({
  properties: {
    name: { type: String, value: '' },
    options: { type: Array, value: [] },
    value: { type: Number, value: -1 },
    placeholder: { type: String, value: '请选择' },
  },
  data: { open: false },
  methods: {
    toggle() {
      const open = !this.data.open;
      this.setData({ open });
      if (open) this.triggerEvent('open', { name: this.data.name });
    },
    select(e) {
      const idx = e.currentTarget.dataset.idx;
      this.setData({ open: false, value: idx });
      this.triggerEvent('change', { value: idx });
    },
  },
});
