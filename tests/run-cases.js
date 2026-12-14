// M4 测试用例执行器
// 用法：先 npm start，再另开终端执行 npm run test:cases [组名...]
//   例：npm run test:cases            执行全部用例
//       npm run test:cases f05-f07     只执行文件名包含 f05-f07 的组
// 每组执行前都会运行 scripts/initdb.js，把数据库重置为演示数据；全部执行完后再重置一次。
// 结果写入 tests/results/latest.json，供生成测试执行记录。
var fs = require('fs');
var path = require('path');
var childProcess = require('child_process');
var lib = require('./lib');

var CASES_DIR = path.join(__dirname, 'cases');
var RESULT_DIR = path.join(__dirname, 'results');

function resetDb() {
  childProcess.execFileSync(process.execPath, [path.join(lib.ROOT, 'scripts', 'initdb.js')], { stdio: 'pipe' });
}

async function main() {
  var filters = process.argv.slice(2);
  var files = fs.readdirSync(CASES_DIR).filter(function (f) {
    return /\.js$/.test(f);
  }).sort().filter(function (f) {
    if (!filters.length) {
      return true;
    }
    return filters.some(function (k) {
      return f.indexOf(k) !== -1;
    });
  });

  try {
    await fetch(lib.BASE + '/');
  } catch (e) {
    console.error('无法访问 ' + lib.BASE + '，请先执行 npm start');
    process.exit(1);
  }

  var all = {};
  var groups = [];
  for (var i = 0; i < files.length; i++) {
    var file = files[i];
    var mod = require(path.join(CASES_DIR, file));
    var results = {};
    var error = null;
    resetDb();
    var ctx = await lib.createContext(results);
    try {
      await mod.run(ctx);
    } catch (e) {
      error = (e && e.stack) || String(e);
    }
    await ctx.close();
    groups.push({ file: file, title: mod.title, error: error, caseIds: Object.keys(results) });
    Object.keys(results).forEach(function (id) {
      if (all[id]) {
        console.warn('用例编号重复：' + id + '（' + file + '）');
      }
      all[id] = { file: file, checks: results[id].checks };
    });
    var failed = Object.keys(results).filter(function (id) {
      return results[id].checks.some(function (c) { return !c.ok; });
    });
    console.log((error || failed.length ? '✗ ' : '✓ ') + file + '：' + Object.keys(results).length + ' 条用例' +
      (failed.length ? '，未通过 ' + failed.join(', ') : '') + (error ? '，脚本出错' : ''));
    if (error) {
      console.log(error.split('\n').slice(0, 4).join('\n'));
    }
  }
  resetDb();

  var ids = Object.keys(all);
  var failedIds = ids.filter(function (id) {
    return all[id].checks.some(function (c) { return !c.ok; });
  });
  failedIds.forEach(function (id) {
    all[id].checks.filter(function (c) { return !c.ok; }).forEach(function (c) {
      console.log('  ' + id + ' [' + c.step + '] 实际：' + c.actual + ' ｜ 预期：' + c.expected);
    });
  });
  var checkCount = ids.reduce(function (n, id) { return n + all[id].checks.length; }, 0);
  console.log('用例 ' + ids.length + ' 条，通过 ' + (ids.length - failedIds.length) + ' 条，未通过 ' + failedIds.length +
    ' 条；检查点 ' + checkCount + ' 个；脚本出错的组 ' + groups.filter(function (g) { return g.error; }).length + ' 个');

  if (!fs.existsSync(RESULT_DIR)) {
    fs.mkdirSync(RESULT_DIR);
  }
  fs.writeFileSync(path.join(RESULT_DIR, 'latest.json'), JSON.stringify({
    base: lib.BASE,
    filters: filters,
    groups: groups,
    cases: all
  }, null, 2));
  if (failedIds.length || groups.some(function (g) { return g.error; })) {
    process.exitCode = 1;
  }
}

main().catch(function (e) {
  console.error(e);
  process.exit(1);
});
