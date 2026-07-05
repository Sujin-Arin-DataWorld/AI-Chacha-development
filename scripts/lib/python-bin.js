'use strict';

// 크로스플랫폼 venv 파이썬 경로. 맥/리눅스 = .venv/bin/python, 윈도우 = .venv\Scripts\python.exe.
// (윈도우 이식성: 하드코딩된 '.venv/bin/python'은 윈도우에서 존재하지 않는 경로다.)

const path = require('node:path');

function venvPythonBin(venvDir) {
  return path.join(venvDir, ...(process.platform === 'win32' ? ['Scripts', 'python.exe'] : ['bin', 'python']));
}

function venvPython(root) {
  return venvPythonBin(path.join(root, '.venv'));
}

module.exports = { venvPython, venvPythonBin };
