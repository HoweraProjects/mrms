using System.Linq.Expressions;
using Microsoft.EntityFrameworkCore;
using Mrms.Application.Abstractions;
using Mrms.Domain.Attachments;
using Mrms.Domain.Auditing;
using Mrms.Domain.Common;
using Mrms.Domain.CustomerContract;
using Mrms.Domain.Identity;
using Mrms.Domain.InventorySpare;
using Mrms.Domain.MasterData;
using Mrms.Domain.Notifications;
using Mrms.Domain.Outsourcing;
using Mrms.Domain.Quotations;
using Mrms.Domain.Repair;
using Mrms.Domain.SystemConfig;

namespace Mrms.Infrastructure.Persistence;

public class MrmsDbContext : DbContext, IAppDbContext
{
    public MrmsDbContext(DbContextOptions<MrmsDbContext> options) : base(options) { }

    public DbSet<User> Users => Set<User>();
    public DbSet<Employee> Employees => Set<Employee>();
    public DbSet<Department> Departments => Set<Department>();
    public DbSet<Role> Roles => Set<Role>();
    public DbSet<Permission> Permissions => Set<Permission>();
    public DbSet<UserRole> UserRoles => Set<UserRole>();
    public DbSet<RolePermission> RolePermissions => Set<RolePermission>();
    public DbSet<RefreshToken> RefreshTokens => Set<RefreshToken>();

    public DbSet<Customer> Customers => Set<Customer>();
    public DbSet<CustomerContact> CustomerContacts => Set<CustomerContact>();
    public DbSet<Product> Products => Set<Product>();
    public DbSet<Device> Devices => Set<Device>();

    public DbSet<Contract> Contracts => Set<Contract>();
    public DbSet<ContractVersion> ContractVersions => Set<ContractVersion>();

    public DbSet<RepairCase> RepairCases => Set<RepairCase>();
    public DbSet<RepairCaseDevice> RepairCaseDevices => Set<RepairCaseDevice>();
    public DbSet<RepairPart> RepairParts => Set<RepairPart>();

    public DbSet<Quotation> Quotations => Set<Quotation>();
    public DbSet<QuotationVersion> QuotationVersions => Set<QuotationVersion>();
    public DbSet<QuotationItem> QuotationItems => Set<QuotationItem>();

    public DbSet<OutsourcingVendor> OutsourcingVendors => Set<OutsourcingVendor>();
    public DbSet<OutsourcingOrder> OutsourcingOrders => Set<OutsourcingOrder>();

    public DbSet<SpareDevice> SpareDevices => Set<SpareDevice>();
    public DbSet<SpareDeviceMovement> SpareDeviceMovements => Set<SpareDeviceMovement>();
    public DbSet<SpareDeviceLoan> SpareDeviceLoans => Set<SpareDeviceLoan>();
    public DbSet<ReplacementRecord> ReplacementRecords => Set<ReplacementRecord>();
    public DbSet<ReturnRecord> ReturnRecords => Set<ReturnRecord>();

    public DbSet<Attachment> Attachments => Set<Attachment>();
    public DbSet<AttachmentVersion> AttachmentVersions => Set<AttachmentVersion>();
    public DbSet<Notification> Notifications => Set<Notification>();
    public DbSet<SystemParam> SystemParams => Set<SystemParam>();

    public DbSet<AuditLog> AuditLogs => Set<AuditLog>();
    public DbSet<ActivityLog> ActivityLogs => Set<ActivityLog>();

    protected override void OnModelCreating(ModelBuilder b)
    {
        base.OnModelCreating(b);

        // Optimistic-locking token on every auditable entity.
        // Soft-delete query filter applied per entity below.

        b.Entity<Department>(e =>
        {
            e.HasIndex(x => x.Code).IsUnique().HasFilter("\"IsDeleted\" = false");
            e.Property(x => x.Code).HasMaxLength(50).IsRequired();
            e.Property(x => x.Name).HasMaxLength(150).IsRequired();
            e.HasOne(x => x.Parent).WithMany(x => x.Children).HasForeignKey(x => x.ParentId).OnDelete(DeleteBehavior.Restrict);
        });

        b.Entity<Employee>(e =>
        {
            e.HasIndex(x => x.Code).IsUnique().HasFilter("\"IsDeleted\" = false");
            e.Property(x => x.Code).HasMaxLength(50).IsRequired();
            e.Property(x => x.Name).HasMaxLength(150).IsRequired();
            e.HasOne(x => x.Department).WithMany().HasForeignKey(x => x.DepartmentId).OnDelete(DeleteBehavior.SetNull);
        });

        b.Entity<User>(e =>
        {
            e.HasIndex(x => x.Username).IsUnique().HasFilter("\"IsDeleted\" = false");
            e.Property(x => x.Username).HasMaxLength(100).IsRequired();
            e.Property(x => x.DisplayName).HasMaxLength(150).IsRequired();
            e.Property(x => x.PasswordHash).HasMaxLength(200).IsRequired();
            e.HasOne(x => x.Department).WithMany().HasForeignKey(x => x.DepartmentId).OnDelete(DeleteBehavior.SetNull);
            e.HasOne(x => x.Employee).WithMany().HasForeignKey(x => x.EmployeeId).OnDelete(DeleteBehavior.SetNull);
        });

        b.Entity<Role>(e =>
        {
            e.HasIndex(x => x.Code).IsUnique().HasFilter("\"IsDeleted\" = false");
            e.Property(x => x.Code).HasMaxLength(50).IsRequired();
            e.Property(x => x.Name).HasMaxLength(100).IsRequired();
            e.Property(x => x.DataScope).HasConversion<string>().HasMaxLength(40);
        });

        b.Entity<Permission>(e =>
        {
            e.HasIndex(x => x.Code).IsUnique();
            e.Property(x => x.Code).HasMaxLength(80).IsRequired();
            e.Property(x => x.Module).HasConversion<string>().HasMaxLength(40);
            e.Property(x => x.Action).HasConversion<string>().HasMaxLength(40);
        });

        b.Entity<UserRole>(e =>
        {
            e.HasIndex(x => new { x.UserId, x.RoleId }).IsUnique();
            e.HasOne(x => x.User).WithMany(u => u.UserRoles).HasForeignKey(x => x.UserId).OnDelete(DeleteBehavior.Cascade);
            e.HasOne(x => x.Role).WithMany(r => r.UserRoles).HasForeignKey(x => x.RoleId).OnDelete(DeleteBehavior.Cascade);
        });

        b.Entity<RolePermission>(e =>
        {
            e.HasIndex(x => new { x.RoleId, x.PermissionId }).IsUnique();
            e.HasOne(x => x.Role).WithMany(r => r.RolePermissions).HasForeignKey(x => x.RoleId).OnDelete(DeleteBehavior.Cascade);
            e.HasOne(x => x.Permission).WithMany(p => p.RolePermissions).HasForeignKey(x => x.PermissionId).OnDelete(DeleteBehavior.Cascade);
        });

        b.Entity<RefreshToken>(e =>
        {
            e.HasIndex(x => x.TokenHash).IsUnique();
            e.Property(x => x.TokenHash).HasMaxLength(128).IsRequired();
            e.HasOne(x => x.User).WithMany().HasForeignKey(x => x.UserId).OnDelete(DeleteBehavior.Cascade);
            e.Ignore(x => x.IsActive);
        });

        b.Entity<Customer>(e =>
        {
            e.HasIndex(x => x.Code).IsUnique().HasFilter("\"IsDeleted\" = false");
            e.Property(x => x.Code).HasMaxLength(50).IsRequired();
            e.Property(x => x.Name).HasMaxLength(200).IsRequired();
        });

        b.Entity<CustomerContact>(e =>
        {
            e.Property(x => x.Name).HasMaxLength(100).IsRequired();
            e.HasOne(x => x.Customer).WithMany(c => c.Contacts).HasForeignKey(x => x.CustomerId).OnDelete(DeleteBehavior.Cascade);
        });

        b.Entity<Product>(e =>
        {
            e.HasIndex(x => x.Code).IsUnique().HasFilter("\"IsDeleted\" = false");
            e.Property(x => x.Code).HasMaxLength(50).IsRequired();
            e.Property(x => x.Name).HasMaxLength(200).IsRequired();
        });

        b.Entity<Device>(e =>
        {
            e.HasIndex(x => x.NormalizedSerialNumber).IsUnique(); // §7.4
            e.Property(x => x.SerialNumber).HasMaxLength(100).IsRequired();
            e.Property(x => x.NormalizedSerialNumber).HasMaxLength(100).IsRequired();
            e.HasOne(x => x.Product).WithMany().HasForeignKey(x => x.ProductId).OnDelete(DeleteBehavior.Restrict);
            e.HasOne(x => x.Customer).WithMany().HasForeignKey(x => x.CustomerId).OnDelete(DeleteBehavior.SetNull);
        });

        b.Entity<Contract>(e =>
        {
            e.HasIndex(x => x.ContractNo).IsUnique();
            e.Property(x => x.ContractNo).HasMaxLength(50).IsRequired();
            e.Property(x => x.Name).HasMaxLength(200).IsRequired();
            e.Property(x => x.Status).HasConversion<string>().HasMaxLength(30);
            e.HasOne(x => x.Customer).WithMany().HasForeignKey(x => x.CustomerId).OnDelete(DeleteBehavior.Restrict);
        });

        b.Entity<ContractVersion>(e =>
        {
            e.HasIndex(x => new { x.ContractId, x.VersionNo }).IsUnique();
            e.HasOne(x => x.Contract).WithMany(c => c.Versions).HasForeignKey(x => x.ContractId).OnDelete(DeleteBehavior.Cascade);
        });

        b.Entity<RepairCase>(e =>
        {
            e.HasIndex(x => x.RepairReceiptNo).IsUnique(); // §7.1
            e.HasIndex(x => x.CaseStatus);                 // §7.7
            e.HasIndex(x => x.CustomerId);
            e.HasIndex(x => x.ProjectNo);
            e.Property(x => x.RepairReceiptNo).HasMaxLength(30).IsRequired();
            e.Property(x => x.ProjectNo).HasMaxLength(50).IsRequired();
            e.Property(x => x.Currency).HasMaxLength(3);
            e.Property(x => x.CaseStatus).HasConversion<string>().HasMaxLength(30);
            e.Property(x => x.TotalNetAmount).HasPrecision(14, 2);
            e.Property(x => x.TotalTaxAmount).HasPrecision(14, 2);
            e.Property(x => x.TotalGrossAmount).HasPrecision(14, 2);
            e.HasOne(x => x.Customer).WithMany().HasForeignKey(x => x.CustomerId).OnDelete(DeleteBehavior.Restrict);
            e.HasOne(x => x.Contract).WithMany().HasForeignKey(x => x.ContractId).OnDelete(DeleteBehavior.SetNull);
            e.HasOne(x => x.AcceptedByEmployee).WithMany().HasForeignKey(x => x.AcceptedByEmployeeId).OnDelete(DeleteBehavior.Restrict);
        });

        b.Entity<RepairCaseDevice>(e =>
        {
            // §7.5 — one serial once per case (empty serials excluded).
            e.HasIndex(x => new { x.RepairCaseId, x.NormalizedSerialNumber }).IsUnique()
                .HasFilter("\"NormalizedSerialNumber\" <> '' AND \"IsDeleted\" = false");
            e.HasIndex(x => x.RepairStatus);            // §7.7
            e.HasIndex(x => x.EstimatedCompletionDate); // §7.7
            e.HasIndex(x => x.RepairEmployeeId);        // §7.7
            e.Property(x => x.SerialNumber).HasMaxLength(100);
            e.Property(x => x.NormalizedSerialNumber).HasMaxLength(100);
            e.Property(x => x.RepairStatus).HasConversion<string>().HasMaxLength(30);
            e.Property(x => x.RepairSubStatus).HasMaxLength(50);
            e.Property(x => x.RepairMethod).HasConversion<string>().HasMaxLength(20);
            e.Property(x => x.RepairHours).HasPrecision(8, 2);
            e.HasOne(x => x.RepairCase).WithMany(c => c.Devices).HasForeignKey(x => x.RepairCaseId).OnDelete(DeleteBehavior.Cascade);
            e.HasOne(x => x.Product).WithMany().HasForeignKey(x => x.ProductId).OnDelete(DeleteBehavior.SetNull);
            e.HasOne(x => x.Device).WithMany().HasForeignKey(x => x.DeviceId).OnDelete(DeleteBehavior.SetNull);
            e.HasOne(x => x.RepairEmployee).WithMany().HasForeignKey(x => x.RepairEmployeeId).OnDelete(DeleteBehavior.SetNull);
        });

        b.Entity<RepairPart>(e =>
        {
            e.Property(x => x.Name).HasMaxLength(200).IsRequired();
            e.Property(x => x.Quantity).HasPrecision(12, 3);
            e.Property(x => x.UnitPrice).HasPrecision(14, 2);
            e.HasOne(x => x.RepairCaseDevice).WithMany(d => d.Parts).HasForeignKey(x => x.RepairCaseDeviceId).OnDelete(DeleteBehavior.Cascade);
        });

        b.Entity<Quotation>(e =>
        {
            e.HasIndex(x => x.QuotationNo).IsUnique(); // §7.2
            e.Property(x => x.QuotationNo).HasMaxLength(30).IsRequired();
            e.Property(x => x.Currency).HasMaxLength(3);
            e.Property(x => x.Status).HasConversion<string>().HasMaxLength(30);
            e.HasOne(x => x.RepairCase).WithMany().HasForeignKey(x => x.RepairCaseId).OnDelete(DeleteBehavior.Restrict);
        });

        b.Entity<QuotationVersion>(e =>
        {
            e.HasIndex(x => new { x.QuotationId, x.VersionNo }).IsUnique(); // §6.4
            e.Property(x => x.QuotationType).HasConversion<string>().HasMaxLength(20);
            e.Property(x => x.Status).HasConversion<string>().HasMaxLength(30);
            e.Property(x => x.NetAmount).HasPrecision(14, 2);
            e.Property(x => x.TaxAmount).HasPrecision(14, 2);
            e.Property(x => x.GrossAmount).HasPrecision(14, 2);
            e.HasOne(x => x.Quotation).WithMany(q => q.Versions).HasForeignKey(x => x.QuotationId).OnDelete(DeleteBehavior.Cascade);
        });

        b.Entity<QuotationItem>(e =>
        {
            e.Property(x => x.Description).HasMaxLength(500).IsRequired();
            e.Property(x => x.Quantity).HasPrecision(12, 3);
            e.Property(x => x.UnitPrice).HasPrecision(14, 2);
            e.Property(x => x.Amount).HasPrecision(14, 2);
            e.HasOne(x => x.QuotationVersion).WithMany(v => v.Items).HasForeignKey(x => x.QuotationVersionId).OnDelete(DeleteBehavior.Cascade);
            e.HasOne(x => x.RepairCaseDevice).WithMany().HasForeignKey(x => x.RepairCaseDeviceId).OnDelete(DeleteBehavior.SetNull);
        });

        b.Entity<OutsourcingVendor>(e =>
        {
            e.HasIndex(x => x.Code).IsUnique().HasFilter("\"IsDeleted\" = false");
            e.Property(x => x.Code).HasMaxLength(50).IsRequired();
            e.Property(x => x.Name).HasMaxLength(200).IsRequired();
        });

        b.Entity<OutsourcingOrder>(e =>
        {
            e.HasIndex(x => x.OutsourcingNo).IsUnique(); // §7.3
            e.HasIndex(x => x.Status);
            e.HasIndex(x => x.VendorId);
            e.Property(x => x.OutsourcingNo).HasMaxLength(30).IsRequired();
            e.Property(x => x.VendorNameSnapshot).HasMaxLength(200).IsRequired();
            e.Property(x => x.Status).HasConversion<string>().HasMaxLength(30);
            e.Property(x => x.Cost).HasPrecision(14, 2);
            e.HasOne(x => x.RepairCaseDevice).WithMany().HasForeignKey(x => x.RepairCaseDeviceId).OnDelete(DeleteBehavior.Restrict);
            e.HasOne(x => x.Vendor).WithMany().HasForeignKey(x => x.VendorId).OnDelete(DeleteBehavior.Restrict);
        });

        b.Entity<SpareDevice>(e =>
        {
            e.HasIndex(x => x.NormalizedSerialNumber).IsUnique(); // §6.5 serial UNIQUE
            e.Property(x => x.SerialNumber).HasMaxLength(100).IsRequired();
            e.Property(x => x.NormalizedSerialNumber).HasMaxLength(100).IsRequired();
            e.Property(x => x.Status).HasConversion<string>().HasMaxLength(30);
            e.Property(x => x.SourceType).HasMaxLength(30);
            e.HasOne(x => x.Product).WithMany().HasForeignKey(x => x.ProductId).OnDelete(DeleteBehavior.SetNull);
        });

        b.Entity<SpareDeviceMovement>(e =>
        {
            e.HasIndex(x => new { x.SpareDeviceId, x.OccurredAt });
            e.Property(x => x.MovementType).HasConversion<string>().HasMaxLength(30);
            e.Property(x => x.StatusAfter).HasConversion<string>().HasMaxLength(30);
            e.HasOne(x => x.SpareDevice).WithMany(s => s.Movements).HasForeignKey(x => x.SpareDeviceId).OnDelete(DeleteBehavior.Cascade);
        });

        b.Entity<SpareDeviceLoan>(e =>
        {
            e.HasIndex(x => x.RepairCaseDeviceId);
            e.HasOne(x => x.SpareDevice).WithMany().HasForeignKey(x => x.SpareDeviceId).OnDelete(DeleteBehavior.Restrict);
            e.HasOne(x => x.RepairCaseDevice).WithMany().HasForeignKey(x => x.RepairCaseDeviceId).OnDelete(DeleteBehavior.Restrict);
        });

        b.Entity<ReplacementRecord>(e =>
        {
            e.Property(x => x.OriginalSerialNumber).HasMaxLength(100);
            e.HasOne(x => x.RepairCaseDevice).WithMany().HasForeignKey(x => x.RepairCaseDeviceId).OnDelete(DeleteBehavior.Restrict);
            e.HasOne(x => x.ReplacementSpare).WithMany().HasForeignKey(x => x.ReplacementSpareId).OnDelete(DeleteBehavior.Restrict);
        });

        b.Entity<ReturnRecord>(e =>
        {
            e.HasOne(x => x.RepairCase).WithMany().HasForeignKey(x => x.RepairCaseId).OnDelete(DeleteBehavior.Cascade);
        });

        b.Entity<Attachment>(e =>
        {
            e.HasIndex(x => new { x.EntityType, x.EntityId });
            e.Property(x => x.EntityType).HasMaxLength(50).IsRequired();
            e.Property(x => x.DocumentType).HasMaxLength(50);
            e.Property(x => x.DisplayName).HasMaxLength(255).IsRequired();
        });

        b.Entity<AttachmentVersion>(e =>
        {
            e.HasIndex(x => new { x.AttachmentId, x.VersionNo }).IsUnique();
            e.Property(x => x.FileName).HasMaxLength(255).IsRequired();
            e.Property(x => x.ContentType).HasMaxLength(150);
            e.Property(x => x.StoragePath).HasMaxLength(500).IsRequired();
            e.Property(x => x.Sha256).HasMaxLength(64);
            e.HasOne(x => x.Attachment).WithMany(a => a.Versions).HasForeignKey(x => x.AttachmentId).OnDelete(DeleteBehavior.Cascade);
        });

        b.Entity<Notification>(e =>
        {
            e.HasIndex(x => new { x.RecipientUserId, x.Channel, x.ReadAt });
            e.HasIndex(x => new { x.Status, x.ScheduledAt });
            e.Property(x => x.EventType).HasMaxLength(60).IsRequired();
            e.Property(x => x.Subject).HasMaxLength(300).IsRequired();
            e.Property(x => x.Channel).HasConversion<string>().HasMaxLength(20);
            e.Property(x => x.Status).HasConversion<string>().HasMaxLength(20);
            e.Property(x => x.LinkEntityType).HasMaxLength(50);
        });

        b.Entity<SystemParam>(e =>
        {
            e.HasIndex(x => x.Key).IsUnique();
            e.Property(x => x.Key).HasMaxLength(100).IsRequired();
            e.Property(x => x.Value).HasMaxLength(500).IsRequired();
        });

        b.Entity<NumberSequence>(e =>
        {
            e.ToTable("number_sequences");
            e.HasKey(x => x.Key);
            e.Property(x => x.Key).HasColumnName("key").HasMaxLength(100);
            e.Property(x => x.Value).HasColumnName("value");
        });

        b.Entity<AuditLog>(e =>
        {
            e.HasIndex(x => new { x.EntityType, x.EntityId, x.OccurredAt });
            e.HasIndex(x => x.OccurredAt);
            e.Property(x => x.Module).HasMaxLength(50);
            e.Property(x => x.EntityType).HasMaxLength(80);
            e.Property(x => x.Action).HasMaxLength(40);
            e.Property(x => x.Result).HasMaxLength(20);
        });

        b.Entity<ActivityLog>(e =>
        {
            e.HasIndex(x => new { x.EntityType, x.EntityId, x.OccurredAt });
        });

        // Concurrency token + soft-delete filter for every AuditableEntity.
        foreach (var entityType in b.Model.GetEntityTypes())
        {
            var clr = entityType.ClrType;
            if (typeof(AuditableEntity).IsAssignableFrom(clr))
            {
                b.Entity(clr).Property(nameof(AuditableEntity.Version)).IsConcurrencyToken();
                b.Entity(clr).HasQueryFilter(BuildSoftDeleteFilter(clr));
            }
        }
    }

    private static LambdaExpression BuildSoftDeleteFilter(Type clrType)
    {
        // e => !e.IsDeleted
        var param = Expression.Parameter(clrType, "e");
        var prop = Expression.Property(param, nameof(ISoftDelete.IsDeleted));
        var body = Expression.Not(prop);
        return Expression.Lambda(body, param);
    }
}
