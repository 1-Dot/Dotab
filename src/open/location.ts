// 在这个标签页里跳去另一个网址。全项目只有这里写 location.href：
// 想打开网页的地方都走 openPage（见 openPage.ts），规矩只写一遍；有测试盯着别处不再直接写
export const setLocation = (url: string) => {
  window.location.href = url
}
