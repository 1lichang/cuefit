// Local only. Never logs in, makes a repository, commits, pushes, or publishes.
import {readFileSync,writeFileSync} from 'node:fs';
const [github, namespace, repo='CueFit'] = process.argv.slice(2);
const valid = name => typeof name === 'string' && /^[A-Za-z0-9][A-Za-z0-9_-]*$/.test(name);
if (![github,namespace,repo].every(valid) || namespace==='local') {
  console.error('用法: node scripts/prepare.mjs GitHub用户名 MoonCakes命名空间 仓库名');
  process.exit(1);
}
const files=['moon.mod','bridge/moon.pkg','cmd/demo/moon.pkg'];
const updated=files.map(path=>{
  const src=readFileSync(path,'utf8');
  if (!src.includes('"local/cuefit"') || /^repository\s*=/m.test(src)) {
    throw Error('此工具只用于首次替换临时包名，请检查 '+path);
  }
  const name=src.replaceAll('"local/cuefit"','"'+namespace+'/cuefit"');
  return path==='moon.mod' ? name.trimEnd()+'\n\nrepository = "https://github.com/'+github+'/'+repo+'"\n' : name;
});
files.forEach((path,i)=>writeFileSync(path,updated[i]));
console.log('已修改本地包配置。请运行 moon info 并检查 git diff，然后重新构建与测试。');
