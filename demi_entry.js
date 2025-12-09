// demi_entry.js
// 单/多进程统一入口
require('dotenv').config();

const threads = process.env.DEMI_THREADS || '1';

if (threads === '1' || threads === '0') {
  require('./demi_signal_test');
} else {
  require('./demi_signal_multi');
}
