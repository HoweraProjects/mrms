using Microsoft.Extensions.DependencyInjection;
using Mrms.Application.Attachments;
using Mrms.Application.Auditing;
using Mrms.Application.CustomerContract;
using Mrms.Application.Dashboard;
using Mrms.Application.Identity.Auth;
using Mrms.Application.Identity.Departments;
using Mrms.Application.Identity.Employees;
using Mrms.Application.Identity.Roles;
using Mrms.Application.Identity.Users;
using Mrms.Application.InventorySpare;
using Mrms.Application.MasterData.Customers;
using Mrms.Application.MasterData.Devices;
using Mrms.Application.MasterData.Products;
using Mrms.Application.Notifications;
using Mrms.Application.Outsourcing;
using Mrms.Application.Quotations;
using Mrms.Application.Repair;
using Mrms.Application.Security;

namespace Mrms.Application;

public static class DependencyInjection
{
    public static IServiceCollection AddApplication(this IServiceCollection services)
    {
        // Identity / foundation
        services.AddScoped<UserAccessService>();
        services.AddScoped<AuthService>();
        services.AddScoped<UserService>();
        services.AddScoped<EmployeeService>();
        services.AddScoped<DepartmentService>();
        services.AddScoped<RoleService>();
        services.AddScoped<AuditQueryService>();
        services.AddScoped<ScopeService>();
        services.AddScoped<ActivityWriter>();

        // Master data
        services.AddScoped<CustomerService>();
        services.AddScoped<ProductService>();
        services.AddScoped<DeviceService>();

        // Domain modules
        services.AddScoped<ContractService>();
        services.AddScoped<RepairCaseService>();
        services.AddScoped<RepairDeviceService>();
        services.AddScoped<QuotationService>();
        services.AddScoped<OutsourcingService>();
        services.AddScoped<SpareService>();
        services.AddScoped<AttachmentService>();
        services.AddScoped<NotificationService>();
        services.AddScoped<DashboardService>();

        return services;
    }
}
