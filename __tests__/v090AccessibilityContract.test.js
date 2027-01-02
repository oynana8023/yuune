/* eslint-env node, jest */
/**
 * v0.90.0 P2-8：所有可点击元素必须有无障碍标签与语义角色。
 * 用 AST 解析 JSX 属性，而不是对源码做子串匹配，避免注释/字符串造成假阳性。
 */
const fs = require('fs');
const path = require('path');
const parser = require('@babel/parser');
const traverse = require('@babel/traverse').default;

const CLICKABLE = new Set(['Pressable', 'TouchableOpacity', 'TouchableHighlight']);
const VALID_ROLES = new Set([
  'button', 'link', 'checkbox', 'radio', 'switch', 'tab', 'menuitem', 'alert',
]);

function collectStringLiterals(node, out = []) {
  if (!node || typeof node !== 'object') return out;
  if (Array.isArray(node)) {
    for (const child of node) collectStringLiterals(child, out);
    return out;
  }
  if (node.type === 'StringLiteral') out.push(node.value);
  for (const key of Object.keys(node)) {
    if (key === 'loc' || key === 'start' || key === 'end') continue;
    collectStringLiterals(node[key], out);
  }
  return out;
}

function collectTsxFiles(dir) {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap(entry => {
    const full = path.join(dir, entry.name);
    return entry.isDirectory()
      ? collectTsxFiles(full)
      : entry.name.endsWith('.tsx')
        ? [full]
        : [];
  });
}

function scanClickables() {
  const items = [];
  for (const file of collectTsxFiles('src')) {
    const code = fs.readFileSync(file, 'utf-8');
    let ast;
    try {
      ast = parser.parse(code, {
        sourceType: 'module',
        plugins: ['typescript', 'jsx'],
      });
    } catch (error) {
      throw new Error(`无法解析 ${file}: ${error.message}`);
    }
    traverse(ast, {
      JSXOpeningElement(nodePath) {
        const name = nodePath.node.name;
        const tag =
          name.type === 'JSXIdentifier'
            ? name.name
            : name.type === 'JSXMemberExpression'
              ? name.property.name
              : '';
        if (!CLICKABLE.has(tag)) return;
        const attrs = {};
        for (const attr of nodePath.node.attributes) {
          if (attr.type !== 'JSXAttribute') continue;
          const key = attr.name.name;
          const value = attr.value;
          if (value && value.type === 'StringLiteral') {
            attrs[key] = value.value;
          } else if (value && value.type === 'JSXExpressionContainer') {
            const literals = collectStringLiterals(value.expression);
            attrs[key] = literals.length > 0 ? literals : 'dynamic';
          } else {
            attrs[key] = true;
          }
        }
        items.push({ file, line: nodePath.node.loc.start.line, tag, attrs });
      },
    });
  }
  return items;
}

describe('v0.90.0 无障碍契约：可点击元素必有标签与角色', () => {
  const clickables = scanClickables();

  it('扫描到全部可点击元素', () => {
    expect(clickables.length).toBeGreaterThan(100);
  });

  it('每个可点击元素都提供无障碍标签，或显式从无障碍树隐藏', () => {
    const missing = clickables.filter(
      item =>
        !item.attrs.accessibilityLabel &&
        !item.attrs['aria-label'] &&
        !item.attrs.accessibilityElementsHidden &&
        !(item.attrs.accessible === false),
    );
    expect(missing.map(m => `${m.file}:${m.line} <${m.tag}>`)).toEqual([]);
  });

  it('带无障碍标签的可点击元素都声明合法的 accessibilityRole', () => {
    const invalid = clickables.filter(item => {
      if (!item.attrs.accessibilityLabel && !item.attrs['aria-label']) return false;
      const roles = Array.isArray(item.attrs.accessibilityRole)
        ? item.attrs.accessibilityRole
        : [item.attrs.accessibilityRole];
      return !roles.some(role => VALID_ROLES.has(role));
    });
    expect(invalid.map(m => `${m.file}:${m.line} role=${m.attrs.accessibilityRole}`)).toEqual([]);
  });
});
