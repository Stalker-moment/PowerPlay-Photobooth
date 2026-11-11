const fs = require('fs');

const origReadlink = fs.readlink;
fs.readlink = function (path, options, callback) {
  if (typeof options === 'function') {
    callback = options;
    options = {};
  }
  return origReadlink.call(fs, path, options, (err, target) => {
    if (err && (err.code === 'EISDIR' || err.code === 'EPERM')) {
      const einval = new Error(`EINVAL: invalid argument, readlink '${path}'`);
      einval.code = 'EINVAL';
      einval.errno = -4071;
      einval.syscall = 'readlink';
      return callback(einval);
    }
    return callback(err, target);
  });
};

const origReadlinkSync = fs.readlinkSync;
fs.readlinkSync = function (path, options) {
  try {
    return origReadlinkSync.call(fs, path, options);
  } catch (err) {
    if (err && (err.code === 'EISDIR' || err.code === 'EPERM')) {
      const einval = new Error(`EINVAL: invalid argument, readlink '${path}'`);
      einval.code = 'EINVAL';
      einval.errno = -4071;
      einval.syscall = 'readlink';
      throw einval;
    }
    throw err;
  }
};

if (fs.promises && fs.promises.readlink) {
  const origPromisesReadlink = fs.promises.readlink;
  fs.promises.readlink = async function (path, options) {
    try {
      return await origPromisesReadlink.call(fs.promises, path, options);
    } catch (err) {
      if (err && (err.code === 'EISDIR' || err.code === 'EPERM')) {
        const einval = new Error(`EINVAL: invalid argument, readlink '${path}'`);
        einval.code = 'EINVAL';
        einval.errno = -4071;
        einval.syscall = 'readlink';
        throw einval;
      }
      throw err;
    }
  };
}
