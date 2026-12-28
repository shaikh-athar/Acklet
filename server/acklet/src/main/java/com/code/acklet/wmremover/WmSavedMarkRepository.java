package com.code.acklet.wmremover;

import org.springframework.data.jpa.repository.JpaRepository;

import java.util.List;
import java.util.Optional;
import java.util.UUID;

public interface WmSavedMarkRepository extends JpaRepository<WmSavedMarkEntity, UUID> {
    List<WmSavedMarkEntity> findByUserIdOrderByUpdatedAtDesc(UUID userId);
    Optional<WmSavedMarkEntity> findByIdAndUserId(UUID id, UUID userId);
    Optional<WmSavedMarkEntity> findByUserIdAndFingerprintHash(UUID userId, String fingerprintHash);
    long countByUserId(UUID userId);
}
