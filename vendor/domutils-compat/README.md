# domutils-compat

Stands in for `domutils` where a package still asks for the 2.8 or 3.2 line.

`domutils` up to 4.0.2 has six advisories about deep and wide documents, fixed in 4.1.0. The 4 line no longer exports
seven names the older lines had: `isTag`, `isCDATA`, `isText`, `isComment`, `isDocument`, `hasChildren` and
`findOneChild`. `css-select` 4 and 5 and `cheerio-select` 2 call `isTag` on it, so a plain override to 4.1 fails with
`adapter.isTag is not a function`.

This package exports everything `domutils` 4.1 exports and adds the seven names back. It holds no tree walking of its
own. The real package is installed under the name `domutils-upstream`, so `npm audit` still sees its true name and
version.

## Use

Copy this folder (without `test/`) next to the `package.json` that owns the lockfile. Then, in that `package.json`:

1. Add `"domutils": "^4.1.2"` under `overrides`. Run `npm install`, then `npm update domutils`. The lockfile now holds
   one `node_modules/domutils` at 4.1.2 and no nested copy.
2. Add `"domutils": "file:./vendor/domutils-compat"` under `dependencies` and change the override to
   `"domutils": "$domutils"`. Run `npm install` twice: the second run drops one `name` line the first one wrote.

Do both steps in this order. Adding the dependency and the `$domutils` override to a lockfile that still has a nested
copy makes npm write links to folders that do not exist. A plain `"domutils": "file:..."` override does the same.

`npm ls domutils` must exit 0 and show every user on `./vendor/domutils-compat`.

It needs Node 22.12 or newer, because the packages that load it use `require()` on an ES module.

## Tests

`npm install && npm test` in the source folder. The tests are not copied into the repos that use it.

## When it can go

When `cheerio`, `cheerio-select`, `css-select`, `htmlparser2` and `renderkid` in the tree ask for `domutils` 4.1 or
newer by themselves: remove the dependency, the override and this folder, and run `npm install`.
