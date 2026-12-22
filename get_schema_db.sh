SqlPackage /Action:Extract \
  /SourceConnectionString:"Server=localhost,1433;Initial Catalog=MiBD;User ID=sa;Password=TU_PASSWORD;TrustServerCertificate=True" \
  /TargetFile:"MiBD.dacpac"