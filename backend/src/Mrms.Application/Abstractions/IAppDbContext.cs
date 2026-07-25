using Microsoft.EntityFrameworkCore;
using Mrms.Domain.Attachments;
using Mrms.Domain.Auditing;
using Mrms.Domain.CustomerContract;
using Mrms.Domain.Identity;
using Mrms.Domain.InventorySpare;
using Mrms.Domain.MasterData;
using Mrms.Domain.Notifications;
using Mrms.Domain.Outsourcing;
using Mrms.Domain.Quotations;
using Mrms.Domain.Repair;
using Mrms.Domain.SystemConfig;

namespace Mrms.Application.Abstractions;

/// <summary>
/// Persistence surface exposed to the application layer. Infrastructure implements this over EF Core.
/// Keeping it as an interface lets services stay free of a concrete DbContext and be unit-tested.
/// </summary>
public interface IAppDbContext
{
    // Identity
    DbSet<User> Users { get; }
    DbSet<Employee> Employees { get; }
    DbSet<Department> Departments { get; }
    DbSet<Role> Roles { get; }
    DbSet<Permission> Permissions { get; }
    DbSet<UserRole> UserRoles { get; }
    DbSet<RolePermission> RolePermissions { get; }
    DbSet<RefreshToken> RefreshTokens { get; }

    // Master data
    DbSet<Customer> Customers { get; }
    DbSet<CustomerContact> CustomerContacts { get; }
    DbSet<Product> Products { get; }
    DbSet<Device> Devices { get; }

    // Customer contract
    DbSet<Contract> Contracts { get; }
    DbSet<ContractVersion> ContractVersions { get; }

    // Repair
    DbSet<RepairCase> RepairCases { get; }
    DbSet<RepairCaseDevice> RepairCaseDevices { get; }
    DbSet<RepairPart> RepairParts { get; }

    // Quotation
    DbSet<Quotation> Quotations { get; }
    DbSet<QuotationVersion> QuotationVersions { get; }
    DbSet<QuotationItem> QuotationItems { get; }

    // Outsourcing
    DbSet<OutsourcingVendor> OutsourcingVendors { get; }
    DbSet<OutsourcingOrder> OutsourcingOrders { get; }

    // Inventory / spares
    DbSet<SpareDevice> SpareDevices { get; }
    DbSet<SpareDeviceMovement> SpareDeviceMovements { get; }
    DbSet<SpareDeviceLoan> SpareDeviceLoans { get; }
    DbSet<ReplacementRecord> ReplacementRecords { get; }
    DbSet<ReturnRecord> ReturnRecords { get; }

    // Attachments / notifications / system
    DbSet<Attachment> Attachments { get; }
    DbSet<AttachmentVersion> AttachmentVersions { get; }
    DbSet<Notification> Notifications { get; }
    DbSet<SystemParam> SystemParams { get; }

    // Auditing
    DbSet<AuditLog> AuditLogs { get; }
    DbSet<ActivityLog> ActivityLogs { get; }

    Task<int> SaveChangesAsync(CancellationToken cancellationToken = default);
}
