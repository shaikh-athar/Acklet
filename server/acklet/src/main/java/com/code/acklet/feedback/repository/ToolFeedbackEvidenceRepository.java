package com.code.acklet.feedback.repository;

import com.code.acklet.feedback.entity.ToolFeedbackEvidence;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.stereotype.Repository;

import java.time.Instant;
import java.util.UUID;

@Repository
public interface ToolFeedbackEvidenceRepository extends JpaRepository<ToolFeedbackEvidence, UUID> {
    long countByIpHashAndCreatedAtAfter(String ipHash, Instant since);
}
