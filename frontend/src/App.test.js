import React from 'react';
import { render, screen, fireEvent, within, cleanup, act } from '@testing-library/react';
import '@testing-library/jest-dom';
import axios from 'axios';

global.TextEncoder = require('util').TextEncoder;
global.TextDecoder = require('util').TextDecoder;
const App = require('./App').default;

jest.mock('axios', () => ({ get: jest.fn(), post: jest.fn() }));
// CRA's Jest resolver predates React Router 7's package exports.
jest.mock('react-router-dom', () => require('react-router/dist/development/index.js'), { virtual: true });
jest.mock('./CaseSystem', () => () => null);

const month = new Date().toISOString().slice(0, 7);
const lead = (id, bizType, source, campus = '金山湖', advisor = 'Dora') => ({
  id, name: `测试客资${id}`, date: `${month}-01`, bizType, source, campus,
  advisor, group_name: '高中', training_project: '雅思', isSigned: '否', intentLevel: 0
});
const records = [
  lead(1, '培训', 'AI搜索'),
  lead(2, '留学', '小红书'),
  lead(3, '培训+留学', 'AI搜索', '佳兆业'),
  lead(4, '培训', '抖音', '佳兆业', 'VIP'),
  { ...lead(5, '培训', 'AI搜索'), date: '2025-01-01' },
  { ...lead(6, '培训', 'AI搜索'), isSigned: '是', income: 1000 }
];

beforeEach(() => {
  window.history.replaceState({}, '', '/crm');
  localStorage.setItem('token', `test.${btoa(JSON.stringify({ exp: Math.floor(Date.now() / 1000) + 3600 }))}.test`);
  axios.get.mockResolvedValue({ data: { data: records } });
  axios.post.mockResolvedValue({ data: { success: true } });
});
afterEach(() => { cleanup(); jest.clearAllMocks(); localStorage.clear(); });

test('业务分类独立筛选、组合来源筛选、重置及记录数保持一致', async () => {
  render(<App />);
  await screen.findByText('共 4 条记录');
  const bizFilter = screen.getByRole('combobox', { name: '业务类型筛选' });
  for (const [type, count] of [['培训', 2], ['留学', 1], ['培训+留学', 1]]) {
    fireEvent.change(bizFilter, { target: { value: type } });
    expect(screen.getByText(`共 ${count} 条记录`)).toBeInTheDocument();
  }
  expect(screen.getByText('测试客资3')).toBeInTheDocument();
  expect(screen.queryByText('测试客资1')).not.toBeInTheDocument();
  fireEvent.change(bizFilter, { target: { value: '培训' } });
  const sourceFilter = screen.getAllByRole('combobox').find(el => el.options[0].value === '全部来源');
  fireEvent.change(sourceFilter, { target: { value: 'AI搜索' } });
  expect(screen.getByText('共 1 条记录')).toBeInTheDocument();
  expect(screen.getByText('测试客资1')).toBeInTheDocument();
  fireEvent.change(sourceFilter, { target: { value: '小红书' } });
  expect(screen.getByText('共 0 条记录')).toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: '重置' }));
  expect(bizFilter.value).toBe('全部业务类型');
  expect(sourceFilter.value).toBe('全部来源');
  expect(screen.getByText('共 4 条记录')).toBeInTheDocument();
});

test('AI搜索位于资源看板抖音右侧，分校区及总数正确', async () => {
  render(<App />);
  await screen.findByText('共 4 条记录');
  fireEvent.click(screen.getByRole('button', { name: /资源看板/ }));
  const sourceTable = screen.getAllByRole('table').find(table => within(table).queryByRole('columnheader', { name: '招生来源' }));
  const headers = within(sourceTable).getAllByRole('columnheader').map(el => el.textContent);
  const aiIndex = headers.indexOf('AI搜索');
  expect(aiIndex).toBe(headers.indexOf('抖音') + 1);
  const rows = within(sourceTable).getAllByRole('row');
  expect(within(rows[1]).getAllByRole('cell')[aiIndex]).toHaveTextContent(/^1$/);
  expect(within(rows[2]).getAllByRole('cell')[aiIndex]).toHaveTextContent(/^1$/);
  expect(within(rows[3]).getAllByRole('cell')[aiIndex]).toHaveTextContent(/^2$/);
});

test('客资录入可选择并提交AI搜索来源', async () => {
  render(<App />);
  await screen.findByText('共 4 条记录');
  fireEvent.click(screen.getByRole('button', { name: /录入客资/ }));
  const source = screen.getByText('来源渠道').parentElement.querySelector('select');
  expect(Array.from(source.options).map(option => option.value)).toContain('AI搜索');
  fireEvent.change(source, { target: { value: 'AI搜索' } });
  const form = source.closest('form');
  fireEvent.change(screen.getByText('姓名').parentElement.querySelector('input'), { target: { value: '测试录入' } });
  await act(async () => { fireEvent.submit(form); });
  expect(axios.post).toHaveBeenCalledWith(expect.stringContaining('/crm'), expect.objectContaining({ source: 'AI搜索', bizType: '培训' }), expect.any(Object));
});

test('资源看板显示地图，历史高德/百度地图客资仍计入各校区和小计', async () => {
  axios.get.mockResolvedValue({ data: { data: [
    lead(7, '培训', '高德/百度地图', '佳兆业'),
    lead(8, '留学', '高德/百度地图', '金山湖')
  ] } });
  render(<App />);
  await screen.findByText('共 2 条记录');
  fireEvent.click(screen.getByRole('button', { name: /资源看板/ }));
  const sourceTable = screen.getAllByRole('table').find(table => within(table).queryByRole('columnheader', { name: '招生来源' }));
  const headers = within(sourceTable).getAllByRole('columnheader').map(el => el.textContent);
  expect(headers).toContain('地图');
  expect(headers).not.toContain('高德/百度地图');
  const mapIndex = headers.indexOf('地图');
  const rows = within(sourceTable).getAllByRole('row');
  expect(within(rows[1]).getAllByRole('cell')[mapIndex]).toHaveTextContent(/^1$/);
  expect(within(rows[2]).getAllByRole('cell')[mapIndex]).toHaveTextContent(/^1$/);
  expect(within(rows[3]).getAllByRole('cell')[mapIndex]).toHaveTextContent(/^2$/);
});
