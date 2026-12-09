import Keyboard from 'vue3-virtual-keyboard-cn/keyboardIndex.vue';
// Reuse the upstream pinyin/candidate engine; HMI owns rendering, focus and edits.
export default {
  extends: Keyboard,
  render: () => null,
  methods: {
    inputBindKeyboard() {},
    findChinese(type, key) {
      if (!this.cn_input) {
        this.cn_list_str = [];
        this.l_min = 0;
        this.l_max = this.maxQuantify;
        return;
      }
      return Keyboard.methods.findChinese.call(this, type, key);
    },
    // The HMI toggle passes the desired mode, rather than asking for a toggle.
    cn_change(mode) {
      this.mode = mode;
      this.cn_input = '';
      this.cn_list_str = [];
      this.l_min = 0;
      this.l_max = this.maxQuantify;
    },
    // HMI owns the active editor; readonly touch focus must not gate key input.
    clickKey(event, key, pass) {
      event.preventDefault();
      event.stopImmediatePropagation();
      if (this.mode === 'cn' && !pass) {
        this.cn_input += key;
        if (['u', 'v', 'i'].includes(this.cn_input[0])) {
          this.cn_list_str = [this.cn_input];
        } else {
          this.findChinese('add', key);
        }
      } else {
        this.setInputValue(key);
      }
      this.$emit('clickKey', key);
    },
    clickNumber(event, key) {
      event.preventDefault();
      if (this.mode === 'cn' && this.cn_input) {
        const word = this.cut_cn_list[Number(key) - 1];
        if (!word) return;
        this.selectCN(word);
        this.setInputValue(word);
      } else {
        this.setInputValue(key);
      }
    },
    del(event) {
      event.preventDefault();
      event.stopImmediatePropagation();
      if (this.mode === 'cn' && this.cn_input) {
        this.cn_input = this.delStringLast(this.cn_input, this.cn_input.length);
        this.cn_list_str = [];
        if (this.cn_input) {
          if (['u', 'v', 'i'].includes(this.cn_input[0])) this.cn_list_str = [this.cn_input];
          else this.findChinese('del');
        }
      } else this.setInputValue(null, 'del');
    },
    setInputValue(key, type = 'set') { this.$emit('edit', type === 'del' ? 'backspace' : key); },
  },
};
