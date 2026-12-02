import React, { useEffect, useState, useCallback } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import {
  Users,
  ShieldAlert,
  Search,
  CheckCircle2,
  ArrowRight,
  Ban,
  UserCheck,
  X,
} from 'lucide-react';
import { mockApi } from '../../services/mockApi';
import { clock } from '../../services/clock';
import { User, Report, Role, UserStatus, AppError } from '../../types';
import { EmptyState } from '../../components/common/EmptyState';
import { ConfirmDialog } from '../../components/common/ConfirmDialog';
import { Skeleton } from '../../components/common/Skeleton';

export const AdminUsersPage: React.FC = () => {
  const [searchParams] = useSearchParams();
  const tabParam = searchParams.get('tab');
  const [activeTab, setActiveTab] = useState<'users' | 'reports'>(
    tabParam === 'reports' ? 'reports' : 'users',
  );

  useEffect(() => {
    if (tabParam === 'reports') {
      setActiveTab('reports');
    } else if (tabParam === 'users') {
      setActiveTab('users');
    }
  }, [tabParam]);
  const [users, setUsers] = useState<User[]>([]);
  const [reports, setReports] = useState<Report[]>([]);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);

  // Filters for users
  const [userSearch, setUserSearch] = useState<string>('');
  const [roleFilter, setRoleFilter] = useState<'all' | Role>('all');
  const [statusFilter, setStatusFilter] = useState<'all' | UserStatus>('all');

  // Filters for reports
  const [reportFilter, setReportFilter] = useState<'all' | 'open' | 'upheld' | 'dismissed'>('all');

  // Confirmation dialogs
  const [userToToggleStatus, setUserToToggleStatus] = useState<{ user: User; nextStatus: UserStatus } | null>(null);
  const [reportToReview, setReportToReview] = useState<{ report: Report; outcome: 'uphold' | 'dismiss' } | null>(null);

  const loadData = useCallback(async () => {
    try {
      setIsLoading(true);
      const [usersData, reportsData] = await Promise.all([
        mockApi.listUsers(),
        mockApi.listReports(),
      ]);
      setUsers(usersData);
      setReports(reportsData);
      setError(null);
    } catch (err) {
      const appErr = err as AppError;
      setError(appErr.message || 'Failed to load user management records.');
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const handleConfirmUserStatus = async () => {
    if (!userToToggleStatus) return;
    try {
      await mockApi.setUserStatus(userToToggleStatus.user.id, userToToggleStatus.nextStatus);
      setUserToToggleStatus(null);
      loadData();
    } catch (err) {
      const appErr = err as AppError;
      alert(appErr.message || 'Failed to update user status.');
    }
  };

  const handleConfirmReportReview = async () => {
    if (!reportToReview) return;
    try {
      await mockApi.reviewReport(reportToReview.report.id, reportToReview.outcome);
      setReportToReview(null);
      loadData();
    } catch (err) {
      const appErr = err as AppError;
      alert(appErr.message || 'Failed to review report.');
    }
  };

  const openReportsCount = reports.filter((r) => r.status === 'open').length;

  // Filtered users
  const filteredUsers = users.filter((u) => {
    const matchesSearch =
      u.name.toLowerCase().includes(userSearch.toLowerCase()) ||
      u.email.toLowerCase().includes(userSearch.toLowerCase()) ||
      u.phone.includes(userSearch);
    const matchesRole = roleFilter === 'all' || u.role === roleFilter;
    const matchesStatus = statusFilter === 'all' || u.status === statusFilter;
    return matchesSearch && matchesRole && matchesStatus;
  });

  // Filtered reports
  const filteredReports = reports.filter((r) => {
    if (reportFilter === 'all') return true;
    return r.status === reportFilter;
  });

  return (
    <div className="space-y-6 w-full max-w-7xl 2xl:max-w-[1536px] pb-10">
      {/* Header */}
      <div className="bg-white rounded-3xl border border-[#E6E7EB] p-6 shadow-xs flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2">
            <div className="w-10 h-10 rounded-2xl bg-[#000000] text-[#86EFAC] flex items-center justify-center font-bold">
              <Users className="w-5 h-5" />
            </div>
            <div>
              <h1 className="text-xl sm:text-2xl font-heading font-extrabold text-[#000000]">
                User Management & Incident Reports
              </h1>
              <p className="text-xs text-[#1F2937] mt-0.5">
                Manage account access and adjudicate customer problem reports
              </p>
            </div>
          </div>
        </div>

        {/* Tab Switcher */}
        <div className="flex items-center gap-1 bg-[#E6E7EB]/70 p-1 rounded-2xl border border-[#DCE0E6]">
          <button
            type="button"
            onClick={() => setActiveTab('users')}
            className={`px-4 py-2 rounded-xl text-xs font-bold transition-all ${
              activeTab === 'users'
                ? 'bg-[#000000] text-white shadow-xs'
                : 'text-[#1F2937] hover:text-[#000000]'
            }`}
          >
            <span>User Accounts ({users.length})</span>
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('reports')}
            className={`px-4 py-2 rounded-xl text-xs font-bold transition-all flex items-center gap-1.5 ${
              activeTab === 'reports'
                ? 'bg-[#000000] text-white shadow-xs'
                : 'text-[#1F2937] hover:text-[#000000]'
            }`}
          >
            <span>Problem Reports</span>
            {openReportsCount > 0 && (
              <span className="px-1.5 py-0.5 rounded-full text-[10px] font-extrabold bg-rose-500 text-white animate-pulse">
                {openReportsCount}
              </span>
            )}
          </button>
        </div>
      </div>

      {error && (
        <div className="p-4 bg-rose-50 border border-rose-200 rounded-2xl text-rose-800 text-xs flex items-center justify-between gap-3 shadow-xs">
          <div className="flex items-center gap-2">
            <ShieldAlert className="w-4 h-4 text-rose-600 shrink-0" />
            <span>{error}</span>
          </div>
          <button
            type="button"
            onClick={loadData}
            className="px-3 py-1.5 rounded-xl bg-rose-700 hover:bg-rose-800 text-white text-xs font-bold transition-colors shrink-0"
          >
            Retry
          </button>
        </div>
      )}

      {/* Users Tab */}
      {activeTab === 'users' && (
        <div className="space-y-4">
          {/* Search & Filters */}
          <div className="bg-white rounded-2xl border border-[#E6E7EB] p-4 shadow-xs flex flex-col sm:flex-row gap-3 items-stretch sm:items-center justify-between">
            <div className="relative flex-1 max-w-md">
              <Search className="w-4 h-4 text-[#374151] absolute left-3.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                placeholder="Search by name, email, or phone..."
                value={userSearch}
                onChange={(e) => setUserSearch(e.target.value)}
                className="w-full pl-9 pr-3.5 py-2 text-xs rounded-xl border border-[#E6E7EB] bg-[#F7F7F8] text-[#000000] focus:outline-none focus:border-[#047857] focus:bg-white"
              />
            </div>

            <div className="flex items-center gap-2 flex-wrap text-xs">
              <select
                aria-label="Filter by role"
                value={roleFilter}
                onChange={(e) => setRoleFilter(e.target.value as 'all' | Role)}
                className="px-3 py-2 rounded-xl border border-[#E6E7EB] bg-[#F7F7F8] font-medium text-[#000000] focus:outline-none focus:border-[#047857]"
              >
                <option value="all">All Roles</option>
                <option value="customer">Customers</option>
                <option value="provider">Providers</option>
                <option value="admin">Admins</option>
              </select>

              <select
                aria-label="Filter by status"
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value as 'all' | UserStatus)}
                className="px-3 py-2 rounded-xl border border-[#E6E7EB] bg-[#F7F7F8] font-medium text-[#000000] focus:outline-none focus:border-[#047857]"
              >
                <option value="all">All Statuses</option>
                <option value="active">Active Only</option>
                <option value="suspended">Suspended Only</option>
              </select>
            </div>
          </div>

          {/* Users Table */}
          {isLoading ? (
            <div className="space-y-2">
              {Array.from({ length: 5 }).map((_, i) => (
                <Skeleton key={i} variant="rectangular" className="h-16 rounded-xl" />
              ))}
            </div>
          ) : filteredUsers.length === 0 ? (
            <EmptyState
              title="No Users Found"
              description="No user accounts match your search or filter criteria."
              actionText={
                userSearch || roleFilter !== 'all' || statusFilter !== 'all'
                  ? 'Reset Filters'
                  : undefined
              }
              onAction={
                userSearch || roleFilter !== 'all' || statusFilter !== 'all'
                  ? () => {
                      setUserSearch('');
                      setRoleFilter('all');
                      setStatusFilter('all');
                    }
                  : undefined
              }
            />
          ) : (
            <div className="bg-white rounded-2xl border border-[#E6E7EB] overflow-hidden shadow-xs">
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="bg-[#F7F7F8] border-b border-[#ECEEF2] text-[#1F2937] uppercase tracking-wider font-semibold">
                    <tr>
                      <th className="py-3 px-4">User</th>
                      <th className="py-3 px-4">Role</th>
                      <th className="py-3 px-4">Contact</th>
                      <th className="py-3 px-4">Status</th>
                      <th className="py-3 px-4">Joined</th>
                      <th className="py-3 px-4 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#ECEEF2]">
                    {filteredUsers.map((user) => (
                      <tr key={user.id} className="hover:bg-[#F7F7F8] transition-colors">
                        <td className="py-3.5 px-4">
                          <div>
                            <p className="font-heading font-bold text-[#000000]">{user.name}</p>
                            <p className="text-[11px] text-[#374151] font-mono">{user.id}</p>
                          </div>
                        </td>
                        <td className="py-3.5 px-4">
                          <span
                            className={`px-2.5 py-0.5 rounded-full text-[10px] font-bold capitalize ${
                              user.role === 'admin'
                                ? 'bg-amber-100 text-amber-900'
                                : user.role === 'provider'
                                  ? 'bg-[#000000] text-[#86EFAC]'
                                  : 'bg-[#ECFDF5] border border-[#A7F3D0] text-[#065F46]'
                            }`}
                          >
                            {user.role}
                          </span>
                        </td>
                        <td className="py-3.5 px-4">
                          <div>
                            <p className="text-[#1F2937]">{user.email}</p>
                            <p className="text-[11px] text-[#374151] font-mono">{user.phone}</p>
                          </div>
                        </td>
                        <td className="py-3.5 px-4">
                          <span
                            className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] font-bold ${
                              user.status === 'active'
                                ? 'bg-[#ECFDF5] text-[#065F46] border border-[#A7F3D0]'
                                : 'bg-rose-50 text-rose-700 border border-rose-200'
                            }`}
                          >
                            {user.status === 'active' ? (
                              <CheckCircle2 className="w-3 h-3 text-[#16A34A]" />
                            ) : (
                              <Ban className="w-3 h-3" />
                            )}
                            <span className="capitalize">{user.status}</span>
                          </span>
                        </td>
                        <td className="py-3.5 px-4 text-[#1F2937]">
                          {clock.formatEAT(user.createdAt, 'd MMM yyyy')}
                        </td>
                        <td className="py-3.5 px-4 text-right">
                          {user.role === 'admin' ? (
                            <span className="text-[11px] text-[#374151] italic">Protected</span>
                          ) : user.status === 'active' ? (
                            <button
                              type="button"
                              onClick={() =>
                                setUserToToggleStatus({ user, nextStatus: 'suspended' })
                              }
                              className="px-3 py-1 rounded-xl bg-rose-50 hover:bg-rose-100 text-rose-700 text-xs font-bold border border-rose-200 transition-colors inline-flex items-center gap-1"
                            >
                              <Ban className="w-3 h-3" />
                              <span>Suspend</span>
                            </button>
                          ) : (
                            <button
                              type="button"
                              onClick={() =>
                                setUserToToggleStatus({ user, nextStatus: 'active' })
                              }
                              className="px-3 py-1 rounded-xl bg-[#ECFDF5] hover:bg-[#D1FAE5] text-[#065F46] text-xs font-bold border border-[#A7F3D0] transition-colors inline-flex items-center gap-1"
                            >
                              <UserCheck className="w-3 h-3" />
                              <span>Reactivate</span>
                            </button>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>
      )}

      {/* Problem Reports Tab */}
      {activeTab === 'reports' && (
        <div className="space-y-4">
          {/* Policy Banner */}
          <div className="bg-amber-50 border border-amber-200 rounded-2xl p-4 text-xs text-amber-900 flex items-start gap-3 shadow-xs">
            <ShieldAlert className="w-5 h-5 text-amber-600 shrink-0 mt-0.5" />
            <div>
              <p className="font-bold text-amber-950">Incident Adjudication Policy</p>
              <p className="mt-0.5 leading-relaxed">
                When an admin <strong className="font-bold">upholds</strong> a report against a provider, their Express eligibility is permanently revoked (overriding previous ratings and admin verifications), and their Express toggle is automatically disabled. Dismissed reports leave provider eligibility unaffected.
              </p>
            </div>
          </div>

          {/* Filter Bar */}
          <div className="flex items-center justify-between gap-3 bg-white p-3 rounded-2xl border border-[#E6E7EB] shadow-xs">
            <div className="flex items-center gap-2">
              <span className="text-xs font-bold text-[#000000]">Filter Status:</span>
              <div className="flex items-center gap-1 text-xs">
                {(['all', 'open', 'upheld', 'dismissed'] as const).map((st) => (
                  <button
                    key={st}
                    type="button"
                    onClick={() => setReportFilter(st)}
                    className={`px-3 py-1 rounded-xl font-bold capitalize transition-colors ${
                      reportFilter === st
                        ? 'bg-[#000000] text-white shadow-xs'
                        : 'bg-[#F7F7F8] text-[#1F2937] hover:text-[#000000]'
                    }`}
                  >
                    {st}
                  </button>
                ))}
              </div>
            </div>
          </div>

          {/* Reports List */}
          {isLoading ? (
            <div className="space-y-3">
              {Array.from({ length: 3 }).map((_, i) => (
                <Skeleton key={i} variant="rectangular" className="h-28 rounded-2xl" />
              ))}
            </div>
          ) : filteredReports.length === 0 ? (
            <EmptyState
              title="No Problem Reports"
              description={
                reportFilter === 'all'
                  ? 'There are currently no problem reports recorded on the platform.'
                  : `There are currently no problem reports with status "${reportFilter}".`
              }
              actionText={reportFilter !== 'all' ? 'Show All Reports' : undefined}
              onAction={reportFilter !== 'all' ? () => setReportFilter('all') : undefined}
            />
          ) : (
            <div className="space-y-3">
              {filteredReports.map((report) => (
                <div
                  key={report.id}
                  className="bg-white rounded-2xl border border-[#E6E7EB] p-5 shadow-xs flex flex-col md:flex-row md:items-center justify-between gap-4"
                >
                  <div className="space-y-2 flex-1">
                    <div className="flex items-center gap-2 flex-wrap">
                      {report.provider && (
                        <>
                          <span className="text-sm font-bold text-[#000000]">
                            Provider: {report.provider.name}
                          </span>
                          <span className="text-xs font-semibold text-amber-700 bg-amber-50 px-2 py-0.5 rounded-full">
                            ★ {Number(report.provider.rating ?? 0).toFixed(1)}
                          </span>
                          <span className="text-xs text-[#374151]">•</span>
                        </>
                      )}
                      {report.errand && (
                        <>
                          <span className="text-xs font-semibold text-[#065F46] bg-[#ECFDF5] border border-[#A7F3D0] px-2 py-0.5 rounded-lg">
                            {report.errand.serviceType} · {report.errand.area}
                          </span>
                          <span className="text-xs text-[#374151]">•</span>
                        </>
                      )}
                      <span className="font-mono text-xs font-bold text-[#065F46] bg-[#ECFDF5] px-2 py-0.5 rounded-lg">
                        {report.id}
                      </span>
                      <span className="text-xs text-[#374151]">•</span>
                      <span className="text-xs text-[#1F2937]">
                        Errand: <span className="font-mono font-medium text-[#000000]">{report.errandId}</span>
                      </span>
                      <span className="text-xs text-[#374151]">•</span>
                      <span
                        className={`px-2.5 py-0.5 rounded-full text-[10px] font-bold capitalize ${
                          report.status === 'open'
                            ? 'bg-amber-100 text-amber-800'
                            : report.status === 'upheld'
                              ? 'bg-rose-100 text-rose-800'
                              : 'bg-[#F7F7F8] text-[#1F2937]'
                        }`}
                      >
                        {report.status}
                      </span>
                    </div>

                    <p className="text-xs font-medium text-[#000000] bg-[#F7F7F8] p-3 rounded-xl border border-[#ECEEF2]">
                      &quot;{report.reason}&quot;
                    </p>

                    <div className="flex flex-wrap items-center gap-4 text-xs text-[#374151]">
                      {report.reporter && (
                        <span>
                          Reporter: <span className="font-medium text-[#1F2937]">{report.reporter.name}</span>
                        </span>
                      )}
                      <span>Reported: {clock.formatEAT(report.createdAt, 'd MMM yyyy, h:mm a')}</span>
                      {report.reviewedAt && (
                        <span>Reviewed: {clock.formatEAT(report.reviewedAt, 'd MMM yyyy, h:mm a')}</span>
                      )}
                      <Link
                        to={`/errands/${report.errandId}`}
                        className="text-[#047857] font-bold hover:underline flex items-center gap-0.5 ml-auto"
                      >
                        <span>View Errand</span>
                        <ArrowRight className="w-3 h-3" />
                      </Link>
                    </div>
                  </div>

                  {/* Actions for open reports */}
                  {report.status === 'open' && (
                    <div className="flex items-center gap-2 self-end md:self-center shrink-0">
                      <button
                        type="button"
                        onClick={() =>
                          setReportToReview({ report, outcome: 'uphold' })
                        }
                        className="px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white font-bold text-xs shadow-xs transition-colors flex items-center gap-1.5"
                      >
                        <ShieldAlert className="w-3.5 h-3.5" />
                        <span>Uphold Report</span>
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          setReportToReview({ report, outcome: 'dismiss' })
                        }
                        className="px-4 py-2 rounded-xl bg-gray-100 hover:bg-gray-200 text-gray-700 font-bold text-xs transition-colors flex items-center gap-1.5"
                      >
                        <X className="w-3.5 h-3.5" />
                        <span>Dismiss</span>
                      </button>
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* User Status Toggle Confirm Dialog */}
      <ConfirmDialog
        isOpen={Boolean(userToToggleStatus)}
        title={userToToggleStatus?.nextStatus === 'suspended' ? 'Suspend User Account' : 'Reactivate User Account'}
        message={
          userToToggleStatus?.nextStatus === 'suspended'
            ? `Are you sure you want to suspend ${userToToggleStatus?.user.name}? Suspended accounts cannot log in or participate in errands.`
            : `Are you sure you want to reactivate ${userToToggleStatus?.user.name}? This will restore their access to the platform.`
        }
        confirmLabel={userToToggleStatus?.nextStatus === 'suspended' ? 'Suspend Account' : 'Reactivate Account'}
        cancelLabel="Cancel"
        isDestructive={userToToggleStatus?.nextStatus === 'suspended'}
        onConfirm={handleConfirmUserStatus}
        onCancel={() => setUserToToggleStatus(null)}
      />

      {/* Report Review Confirm Dialog */}
      <ConfirmDialog
        isOpen={Boolean(reportToReview)}
        title={reportToReview?.outcome === 'uphold' ? 'Uphold Problem Report' : 'Dismiss Problem Report'}
        message={
          reportToReview?.outcome === 'uphold'
            ? 'Are you sure you want to UPHOLD this report? This will permanently revoke the provider’s Express eligibility and reset their Express toggle.'
            : 'Are you sure you want to DISMISS this report? The provider’s Express eligibility will remain unaffected.'
        }
        confirmLabel={reportToReview?.outcome === 'uphold' ? 'Uphold Report' : 'Dismiss Report'}
        cancelLabel="Cancel"
        isDestructive={reportToReview?.outcome === 'uphold'}
        onConfirm={handleConfirmReportReview}
        onCancel={() => setReportToReview(null)}
      />
    </div>
  );
};

