import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import test from 'node:test';
import { build } from 'esbuild';
import React from 'react';
import { renderToString } from 'react-dom/server';

// Render the real App shell while auth has no profile yet, just as Supabase
// does at boot. Peripheral views/providers are isolated; no backend is called.
test('real app startup renders login safely before the user profile has loaded', async () => {
  const components = ['Navbar', 'Sidebar', 'LoginView', 'WelcomeOverlay', 'PwaInstallPrompt', 'PersonalAssistant', 'NotificationDetail', 'CheckOutSummaryModal', 'EmployeeDashboard', 'ExecutiveDashboard', 'EmployeeDirectory', 'MyCVView', 'AttendanceDashboard', 'GeofenceSettingsView', 'SchedulesHolidaysView', 'TasksView', 'TaskPerformanceInsights', 'PMRoom', 'LeaveManagement', 'KPIDashboard', 'ReportsCenter', 'RolesPermissionsView', 'CompanySettingsView'];
  components.push('DashboardLoading');
  const result = await build({
    stdin: { contents: "export { default as App } from './src/App'; export { setStartupAuth } from 'startup-context';", resolveDir: process.cwd(), loader: 'tsx' },
    bundle: true, write: false, platform: 'node', format: 'cjs', jsx: 'automatic', packages: 'external',
    plugins: [{ name: 'isolate-startup-dependencies', setup(bundle) {
      bundle.onResolve({ filter: /^react(?:\/.*)?$/ }, ({ path }) => ({ path, external: true }));
      bundle.onResolve({ filter: /startup-context|context\/(AuthContext|DataContext|ThemeContext)$|i18n\/LanguageContext$/ }, () => ({ path: 'context', namespace: 'startup-test' }));
      bundle.onResolve({ filter: /components\// }, () => ({ path: 'views', namespace: 'startup-test' }));
      bundle.onResolve({ filter: /hooks\/useAutomaticPushNotifications$/ }, () => ({ path: 'push', namespace: 'startup-test' }));
      bundle.onLoad({ filter: /.*/, namespace: 'startup-test' }, ({ path }) => ({ loader: 'tsx', contents: path === 'context' ? `
        let auth = {};
        export const setStartupAuth = value => { auth = value; };
        export const useAuth = () => auth;
        export const useData = () => ({ leaveRequests: [], attendanceRecords: [], kpiRecords: [] });
        export const useLanguage = () => ({ isRtl: false, t: value => value });
        export const AuthProvider = ({children}) => children;
        export const DataProvider = AuthProvider, ThemeProvider = AuthProvider, LanguageProvider = AuthProvider;
      ` : path === 'push' ? 'export const useAutomaticPushNotifications = () => {};' : `
        import React from 'react';
        ${components.map(name => `export const ${name} = () => React.createElement('div', null, '${name === 'LoginView' ? 'Startup login ready' : name}');`).join('\n')}
      ` }));
    } }],
  });
  const module = { exports: {} as { App: React.ComponentType; setStartupAuth: (value: object) => void } };
  new Function('require', 'module', 'exports', result.outputFiles[0].text)(createRequire(import.meta.url), module, module.exports);
  for (const isAuthenticated of [false, true]) {
    module.exports.setStartupAuth({ isAuthenticated, currentUser: undefined, isFullAccessUser: false, hasPermission: () => false });
    assert.match(renderToString(React.createElement(module.exports.App)), /Startup login ready/);
  }
});
