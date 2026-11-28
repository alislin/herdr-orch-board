// doc-view — 契约/账本文档查看弹窗。由 orch-board 经 openOverlay 打开：
//   openOverlay({ mod: "doc-view", kind: "window", width: 780, height: 0.9,
//                 key: "doc-<编排tag>/<文件名>", props: { path, on, title, machine } })
// props(): path = 文档绝对路径；on = 机器名（null=本地，本地才可"在编辑器打开"）；
// title = 显示标题；machine = 标题旁的机器标注。关闭：closeOverlay(props().overlay)。
// 内容：每行独立块自然换行（不做横向滚动），2000 行上限 + 截断提示；
// 窗口式浮层（可拖动、点击旁边不关闭、key 记住落点、同名重复打开自动替换）。

import { View, div } from "gpui-kit";
import { v_flex, h_flex } from "gpui-base";
import { readTextFile, exec, props, theme, closeOverlay } from "herdr";

// 渲染行数上限：契约/账本实际都是几百行；超过即截断并提示（readTextFile
// 本身另有 1 MiB 上限，超大文件会走到读取失败分支）。
const MAX_LINES = 2000;

export default class DocView extends View {
  init(_props, cx) {
    const p = props() ?? {};
    this.path = p.path != null ? String(p.path) : "";
    this.on = p.on != null ? String(p.on) : null;
    this.title = p.title != null ? String(p.title) : this.path.split(/[\\/]/).pop() || "文档";
    this.machine = p.machine != null ? String(p.machine) : null;
    this.lines = null;   // null = 读取中
    this.err = null;
    this.truncated = false;
    cx.spawn(async (cx) => {
      try {
        const txt = (await readTextFile(this.path, this.on ? { on: this.on } : undefined).catch(() => null)) ?? null;
        if (txt == null) {
          this.err = "文件不存在、过大或不可读: " + this.path + (this.on ? "（主机 " + this.on + "）" : "");
        } else {
          const all = txt.replace(/^\uFEFF/, "").replace(/\r\n/g, "\n").replace(/\r/g, "\n").split("\n");
          if (all.length > MAX_LINES) { this.lines = all.slice(0, MAX_LINES); this.truncated = true; }
          else this.lines = all;
        }
      } catch (e) { this.err = String((e && e.message) || e); }
      cx.notify();
    });
  }

  render(_cx) {
    const t = theme();
    const stop = (_e, cx) => cx.stop_propagation();
    const head = h_flex().gap(8).items_center().px(12).pt(10).pb(8).children([
      div().flex_none().text_size(12).font_bold().text_color(t.foreground)
        .child("📄 " + this.title + (this.machine ? "（主机 " + this.machine + "）" : "")),
      div().flex_1(),
      ...(!this.on && this.path ? [h_flex().flex_none().px(8).h(22).rounded(6).text_size(11).font_semibold()
        .text_color(t.muted).items_center()
        .hover((el) => el.bg(t.hover))
        .on_mouse_down("left", stop)
        .on_click((_e, cx) => { exec("cmd", ["/c", "start", "", this.path]).catch(() => {}); })
        .child("在编辑器打开")] : []),
      h_flex().flex_none().px(8).h(22).rounded(6).text_size(11).text_color(t.dim).items_center()
        .hover((el) => el.bg(t.hover))
        .on_mouse_down("left", stop)
        .on_click((_e, cx) => { try { closeOverlay(props()?.overlay); } catch {} })
        .child("✕"),
    ]);
    let body;
    if (this.err) {
      body = v_flex().flex_1().min_h(0).p(12).children([
        div().text_size(12).text_color(t.blocked).child("⚠ " + this.err),
      ]);
    } else if (this.lines === null) {
      body = v_flex().flex_1().min_h(0).p(12).children([
        div().text_size(12).text_color(t.muted).child("读取中…"),
      ]);
    } else {
      body = v_flex().id("doc-scroll").flex_1().min_h(0).overflow_y_scrollbar().px(12).pb(12).gap(1)
        .children(this.lines.map((line) => div().w_full().text_size(11.5).text_color(t.foreground)
          .child(line === "" ? " " : line))
          .concat(this.truncated ? [div().w_full().pt(8).text_size(11).font_semibold().text_color(t.blocked)
            .child("⚠ 内容超过 " + MAX_LINES + " 行已截断 —— 完整文件在编排根 " + (this.on ? "（主机 " + this.on + "）" : "") + "下")] : []));
    }
    return v_flex().size_full().bg(t.canvas).children([head, div().flex_none().border_t(1).border_color(t.border), body]);
  }
}
