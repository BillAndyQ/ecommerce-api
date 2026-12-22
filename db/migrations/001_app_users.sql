-- Une cada usuario de Auth0 con su empleado
CREATE TABLE dbo.AppUsers (
  Auth0UserId varchar(128) NOT NULL,
  EmployeeID int NOT NULL,
  LinkedAt datetime2(0) NOT NULL CONSTRAINT DF_AppUsers_LinkedAt DEFAULT SYSUTCDATETIME(),
  CONSTRAINT PK_AppUsers PRIMARY KEY (Auth0UserId),
  CONSTRAINT UQ_AppUsers_EmployeeID UNIQUE (EmployeeID),
  CONSTRAINT FK_AppUsers_Employees FOREIGN KEY (EmployeeID) REFERENCES dbo.Employees (EmployeeID)
);
