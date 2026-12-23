// 控件样张页（272）。网址带 theme 的是其中一个框，不带的是外壳。
// 两边都动态加载：框里要先把用户数据隔开，才能碰别的代码
import { lookFromQuery } from './look'

const look = lookFromQuery(location.search)
if (look) void import('./frame').then(({ openFrame }) => openFrame(look))
else void import('./shell').then(({ openShell }) => openShell())
