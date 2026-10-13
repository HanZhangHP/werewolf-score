// 自定义下拉选择：替代原生 picker 的滚轮弹窗；支持搜索过滤（长名单用）
// properties: name（多选框互斥用）, options（字符串数组）, value（选中下标，-1 未选）, placeholder
// events: change {value: 下标（对应 options 原下标）}, open {name}
Component({
  properties: {
    name: { type: String, value: '' },
    options: { type: Array, value: [] },
    value: { type: Number, value: -1 },
    placeholder: { type: String, value: '请选择' },
  },
  data: { open: false, keyword: '', filtered: [] },
  observers: {
    'keyword, options': function (kw, opts) {
      const k = (kw || '').trim().toLowerCase();
      const filtered = (opts || [])
        .map((label, i) => ({ i, label }))
        .filter(x => !k || String(x.label).toLowerCase().includes(k));
      this.setData({ filtered });
    },
  },
  methods: {
    toggle() {
      const open = !this.data.open;
      this.setData({ open, keyword: '' });
      if (open) this.triggerEvent('open', { name: this.data.name });
    },
    onSearch(e) {
      this.setData({ keyword: e.detail.value });
    },
    select(e) {
      const idx = Number(e.currentTarget.dataset.idx);
      this.setData({ open: false, keyword: '', value: idx });
      this.triggerEvent('change', { value: idx });
    },
  },
});
